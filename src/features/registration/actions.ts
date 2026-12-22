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
    const result = await registrationService.createPaymentForRegistration(
      parsed.data,
    );
    return { ok: true as const, ...result };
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

export async function checkRegistrationPayment(payload: unknown) {
  const parsed = z.string().trim().min(1).max(120).safeParse(payload);
  if (!parsed.success) {
    return { ok: false as const, error: "Payment was not found." };
  }

  try {
    const payment = await paymentService.findPaymentByReference(parsed.data);
    if (!payment) {
      return { ok: false as const, error: "Payment was not found." };
    }
    if (payment.status !== "SUCCESSFUL") {
      return {
        ok: true as const,
        status: payment.status,
        ticket: null,
      };
    }
    if (!payment.registrationId) {
      return { ok: false as const, error: "Payment was not found." };
    }
    const ticket = await registrationService.findRegistrationTicketDetails(
      payment.registrationId,
    );
    return {
      ok: true as const,
      status: payment.status,
      ticket,
    };
  } catch (error) {
    return {
      ok: false as const,
      error:
        error instanceof Error
          ? error.message
          : "Payment status could not be checked.",
    };
  }
}
