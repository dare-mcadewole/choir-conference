"use server";
import { z } from "zod";
import * as paymentService from "@/features/payment/service";
import { registrationSchema } from "@/features/registration/validation";
import * as registrationService from "@/features/registration/service";

export async function submitRegistration(payload: unknown) {
  const parsed = registrationSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false as const,
      error: parsed.error.issues[0]?.message ?? "Please review the form.",
    };
  }

  try {
    const result = await registrationService.createRegistration(parsed.data);
    return { ok: true as const, ...result };
  } catch (error) {
    return {
      ok: false as const,
      error:
        error instanceof Error
          ? error.message
          : "Registration could not be completed.",
    };
  }
}

export async function retryRegistrationPayment(payload: unknown) {
  const parsed = z.uuid().safeParse(payload);
  if (!parsed.success) {
    return { ok: false as const, error: "Registration was not found." };
  }

  try {
    const result = await paymentService.startRegistrationPayment(parsed.data);
    return { ok: true as const, result };
  } catch (error) {
    return {
      ok: false as const,
      error:
        error instanceof Error ? error.message : "Payment could not be started.",
    };
  }
}
