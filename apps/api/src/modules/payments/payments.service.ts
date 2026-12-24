import { randomUUID } from "node:crypto";
import { AppError } from "../../common/errors.js";
import { env } from "../../config/env.js";
import { log } from "../../middleware/logger.js";
import { cashfreeProvider } from "./payments.cashfree.js";
import { paymentCurrency, paymentPacks } from "./payments.config.js";
import type { PaymentProvider } from "./payments.provider.js";
import * as repo from "./payments.repo.js";

const provider: PaymentProvider = env.CASHFREE_STUB
  ? {
      ...cashfreeProvider,
      /** Stub order creation only so even e2e credits require a signed webhook. */
      createOrder: ({ orderId }) => Promise.resolve({ sessionId: `session_stub_${orderId}` }),
    }
  : cashfreeProvider;

export function listPacks() {
  return paymentPacks;
}

/** Only server configuration can set prices and credits. */
export async function createOrder(userId: string, email: string, packId: string) {
  const pack = paymentPacks.find((candidate) => candidate.id === packId);
  if (!pack) throw new AppError(400, "This pack does not exist.");
  const id = randomUUID();
  const { sessionId } = await provider.createOrder({
    orderId: id,
    amount: pack.amount,
    userId,
    email,
    packId: pack.id,
    label: pack.label,
  });
  await repo.insertOrder({
    id,
    userId,
    packId: pack.id,
    credits: pack.credits,
    amount: pack.amount,
  });
  return { id, sessionId, amount: pack.amount, currency: paymentCurrency };
}

export async function getOrder(userId: string, id: string) {
  const order = await repo.findUserOrder(userId, id);
  if (!order) throw new AppError(404, "Order not found");
  return order;
}

/** Acknowledge unrelated events to stop provider retries. */
export async function handleWebhook(rawBody: string, header: (name: string) => string | undefined) {
  if (!provider.verifyWebhook(rawBody, header)) {
    throw new AppError(400, "The webhook signature is not valid.");
  }
  const event = provider.parseEvent(rawBody);
  if (event.kind === "ignored") return;
  const order = await repo.findOrderById(event.orderId);
  if (!order) return log.warn(`webhook ${event.kind} for unknown order=${event.orderId}`);
  if (event.kind === "paid") {
    if (event.amount !== order.amount) {
      return log.error(
        `webhook payment amount does not match order=${order.id} paid=${event.amount} expected=${order.amount}`,
      );
    }
    if (await repo.recordPurchase(order, event.paymentId)) {
      log.info(`payment credited order=${order.id} credits=${order.credits}`);
    }
    return;
  }
  const credits = refundedCredits(order, event.amount);
  if (await repo.recordRefund(order, event.refundId, credits)) {
    log.info(`refund debited order=${order.id} credits=${credits}`);
  }
}

/** Round partial refunds proportionally so refunding three fifths of a five-credit pack debits three. */
function refundedCredits(order: { credits: number; amount: number }, refundedAmount: number) {
  return Math.round((order.credits * refundedAmount) / order.amount);
}
