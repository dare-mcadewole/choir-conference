"use client";

import type PaystackInline from "@paystack/inline-js";
import type { PaystackCheckoutConfig } from "@/features/payment/types";

type PaystackTransactionOptions = Parameters<
  PaystackInline["newTransaction"]
>[0];

export async function openPaystackCheckout(
  config: PaystackCheckoutConfig,
  handlers: {
    shouldOpen?: () => boolean;
    onLoad?: () => void;
    onSuccess: (reference: string) => void;
    onCancel: () => void;
    onError: (message: string) => void;
  },
) {
  const { default: PaystackPop } = await import("@paystack/inline-js");
  if (handlers.shouldOpen && !handlers.shouldOpen()) return;
  const paystack = new PaystackPop();
  const options: PaystackTransactionOptions = {
    key: config.publicKey,
    email: config.email,
    amount: config.amount,
    currency: config.currency,
    reference: config.reference,
    subaccountCode: config.subaccountCode,
    metadata: config.metadata,
    channels: ["card", "bank_transfer", "ussd"],
    onLoad: () => handlers.onLoad?.(),
    onSuccess: (transaction) =>
      handlers.onSuccess(transaction.reference ?? config.reference),
    onCancel: handlers.onCancel,
    onError: (error) =>
      handlers.onError(error.message ?? "Could not load secure checkout."),
  };

  // Base UI drawers/dialogs lock body pointer events; Paystack's iframe needs
  // them enabled to accept clicks.
  document.body.style.pointerEvents = "auto";
  paystack.newTransaction(options);
}
