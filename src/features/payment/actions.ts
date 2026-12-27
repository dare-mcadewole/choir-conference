"use server";

import { z } from "zod";
import * as paymentService from "@/features/payment/service";

export async function getBulkPaymentMembers(payload: unknown) {
  const parsed = z.uuid().safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false as const,
      error: "Select an assembly to load its registrants.",
    };
  }

  try {
    const result = await paymentService.findBulkPaymentMembers(parsed.data);
    if (!result) {
      return { ok: false as const, error: "Assembly was not found." };
    }
    return { ok: true as const, members: result.members };
  } catch (error) {
    if (error instanceof paymentService.BulkPaymentsUnavailableError) {
      return { ok: false as const, error: error.message };
    }
    return {
      ok: false as const,
      error: "Could not load registrants for this assembly. Please try again.",
    };
  }
}

const bulkCheckoutSchema = z.object({
  assemblyId: z.uuid("Select an assembly."),
  registrationIds: z
    .array(z.uuid())
    .min(1, "Select at least one registrant.")
    .max(1000),
  email: z.string().trim().email("Enter a valid email address."),
});

export async function startBulkPaymentCheckout(payload: unknown) {
  const parsed = bulkCheckoutSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false as const,
      error: parsed.error.issues[0]?.message ?? "Check your selection.",
    };
  }

  try {
    const checkout = await paymentService.prepareBulkPaystackCheckout(
      parsed.data,
    );
    return { ok: true as const, checkout };
  } catch (error) {
    return {
      ok: false as const,
      error:
        error instanceof Error
          ? error.message
          : "Payment could not be started.",
    };
  }
}

export async function checkBulkPaymentStatus(payload: unknown) {
  const parsed = z.string().trim().min(1).max(120).safeParse(payload);
  if (!parsed.success) {
    return { ok: false as const, error: "Payment was not found." };
  }

  try {
    const payment = await paymentService.findPaymentByReference(parsed.data);
    if (!payment) {
      return { ok: false as const, error: "Payment was not found." };
    }
    return { ok: true as const, status: payment.status };
  } catch {
    return {
      ok: false as const,
      error: "Payment status could not be checked.",
    };
  }
}
