import { and, eq, sql } from "drizzle-orm";
import { db } from "../../db/client.js";
import { lockActiveAccount, type Tx } from "../../db/deleted-accounts.js";
import { creditsLedger, paymentOrders } from "../../db/schema.js";

type PaymentOrder = typeof paymentOrders.$inferSelect;
type NewOrder = typeof paymentOrders.$inferInsert & { userId: string };

export async function insertOrder(order: NewOrder) {
  await db.transaction(async (tx) => {
    await lockActiveAccount(tx, order.userId);
    await tx.insert(paymentOrders).values(order);
  });
}

export async function findUserOrder(userId: string, id: string) {
  const [row] = await db
    .select({ id: paymentOrders.id, status: paymentOrders.status, credits: paymentOrders.credits })
    .from(paymentOrders)
    .where(and(eq(paymentOrders.id, id), eq(paymentOrders.userId, userId)));
  return row;
}

export async function findOrderById(id: string) {
  const [row] = await db.select().from(paymentOrders).where(eq(paymentOrders.id, id));
  return row;
}

/**
 * Lock the order before ledger inserts to prevent duplicate webhook deadlocks.
 *
 * @remarks
 * Each insert otherwise holds a key-share lock that conflicts with updating the unique provider payment ID.
 */
async function lockOrder(tx: Tx, id: string) {
  const [order] = await tx
    .select({ userId: paymentOrders.userId })
    .from(paymentOrders)
    .where(eq(paymentOrders.id, id))
    .for("update");
  return order;
}

/** Serialize webhooks on the order so the unique purchase index suppresses duplicate credits. */
export async function recordPurchase(order: PaymentOrder, providerPaymentId: string) {
  return db.transaction(async (tx) => {
    const locked = await lockOrder(tx, order.id);
    if (!locked) return false;
    const inserted = await tx
      .insert(creditsLedger)
      .values({
        userId: locked.userId,
        delta: order.credits,
        reason: "purchase",
        paymentOrderId: order.id,
        paymentRef: providerPaymentId,
      })
      .onConflictDoNothing()
      .returning({ id: creditsLedger.id });
    if (inserted.length === 0) return false;
    await tx
      .update(paymentOrders)
      .set({ status: "paid", providerPaymentId, paidAt: sql`now()` })
      .where(eq(paymentOrders.id, order.id));
    return true;
  });
}

/** Key debits by refund ID so each partial refund counts once. */
export async function recordRefund(order: PaymentOrder, providerRefundId: string, credits: number) {
  return db.transaction(async (tx) => {
    const locked = await lockOrder(tx, order.id);
    if (!locked) return false;
    const inserted = await tx
      .insert(creditsLedger)
      .values({
        userId: locked.userId,
        delta: -credits,
        reason: "refund",
        paymentOrderId: order.id,
        paymentRef: providerRefundId,
      })
      .onConflictDoNothing({ target: creditsLedger.paymentRef })
      .returning({ id: creditsLedger.id });
    if (inserted.length === 0) return false;
    await tx
      .update(paymentOrders)
      .set({ status: "refunded" })
      .where(eq(paymentOrders.id, order.id));
    return true;
  });
}
