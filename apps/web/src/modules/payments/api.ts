import { api, request } from "@/lib/api";
import { cashfreeMode } from "./config/payments";
import type { CashfreeCheckout } from "./types";

export async function createOrder(packId: string) {
  return request(api.payments.orders.$post({ json: { packId } }));
}

export async function getOrder(id: string) {
  const res = await api.payments.orders[":id"].$get({ param: { id } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function getPacks() {
  const res = await api.payments.packs.$get();
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const cashfreeScriptUrl = "https://sdk.cashfree.com/js/v3/cashfree.js";
let loading: Promise<CashfreeCheckout> | undefined;

/**
 * Loads Cashfree's checkout script once and returns the checkout client.
 *
 * @remarks
 * A failed load clears the cached promise, so the next Buy click tries again.
 */
export function loadCashfree() {
  loading ??= new Promise<CashfreeCheckout>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = cashfreeScriptUrl;
    script.onload = () =>
      window.Cashfree
        ? resolve(window.Cashfree({ mode: cashfreeMode }))
        : reject(new Error("Cashfree checkout did not load"));
    script.onerror = () => reject(new Error("Cashfree checkout did not load"));
    document.head.append(script);
  }).catch((error: unknown) => {
    loading = undefined;
    throw error;
  });
  return loading;
}
