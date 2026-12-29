import crypto from "crypto";
import { eq } from "drizzle-orm";
import type { Transaction } from "@mycgac/pay";
import { getDb } from "@/db";
import {
  paymentRegistrations,
  payments,
  type PaymentStatus,
} from "@/features/payment/schema";
import { registrations } from "@/features/registration/schema";
import { tickets } from "@/features/ticket/schema";

export type ReconcileOutcome = {
  status: PaymentStatus;
  confirmedRegistrationIds: string[];
  mismatch: boolean;
};

function registrationCode() {
  return `ACC27-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}

function matchesPayment(
  payment: typeof payments.$inferSelect,
  transaction: Transaction,
) {
  return (
    payment.providerReference === transaction.reference &&
    transaction.externalEntityId === payment.id &&
    transaction.amount === payment.amountMinor &&
    transaction.currency.toUpperCase() === payment.currency.toUpperCase()
  );
}

/**
 * Applies a verified CGACPay transaction to a local payment. Only a fully
 * matching success confirms registrations, and only the first such transition
 * returns registrations to notify.
 */
export async function reconcilePayment(
  paymentId: string,
  transaction: Transaction,
): Promise<ReconcileOutcome> {
  const db = getDb();
  return db.transaction(async (tx) => {
    const [locked] = await tx
      .select()
      .from(payments)
      .where(eq(payments.id, paymentId))
      .for("update");
    if (!locked) throw new Error("Payment was not found.");

    if (transaction.reference !== locked.providerReference) {
      console.error("CGACPay returned a different payment reference.", {
        paymentId: locked.id,
      });
      return {
        status: locked.status,
        confirmedRegistrationIds: [],
        mismatch: true,
      };
    }

    if (locked.status === "SUCCESSFUL") {
      return {
        status: locked.status,
        confirmedRegistrationIds: [],
        mismatch: false,
      };
    }

    if (transaction.status === "failed" || transaction.status === "abandoned") {
      await tx
        .update(payments)
        .set({ status: "FAILED", updatedAt: new Date() })
        .where(eq(payments.id, locked.id));
      return {
        status: "FAILED",
        confirmedRegistrationIds: [],
        mismatch: false,
      };
    }

    if (transaction.status !== "success") {
      return {
        status: locked.status,
        confirmedRegistrationIds: [],
        mismatch: false,
      };
    }

    if (!matchesPayment(locked, transaction)) {
      console.error("CGACPay transaction does not match the payment.", {
        paymentId: locked.id,
        reference: transaction.reference,
        status: transaction.status,
      });
      return {
        status: locked.status,
        confirmedRegistrationIds: [],
        mismatch: true,
      };
    }

    const paidAt = transaction.paidAt ? new Date(transaction.paidAt) : null;
    await tx
      .update(payments)
      .set({
        status: "SUCCESSFUL",
        paidAt: paidAt && !Number.isNaN(paidAt.getTime()) ? paidAt : new Date(),
        updatedAt: new Date(),
      })
      .where(eq(payments.id, locked.id));

    const rows = await tx
      .select({
        id: registrations.id,
        status: registrations.status,
        registrationCode: registrations.registrationCode,
      })
      .from(paymentRegistrations)
      .innerJoin(
        registrations,
        eq(paymentRegistrations.registrationId, registrations.id),
      )
      .where(eq(paymentRegistrations.paymentId, locked.id));

    const confirmedRegistrationIds: string[] = [];
    for (const registration of rows) {
      if (registration.status !== "PENDING_PAYMENT") continue;

      const [existingTicket] = await tx
        .select({ token: tickets.token })
        .from(tickets)
        .where(eq(tickets.registrationId, registration.id))
        .limit(1);
      const token =
        existingTicket?.token ?? crypto.randomBytes(32).toString("base64url");
      await tx
        .update(registrations)
        .set({
          status: "CONFIRMED",
          registrationCode: registration.registrationCode ?? registrationCode(),
          ticketToken: token,
          confirmedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(registrations.id, registration.id));
      if (!existingTicket) {
        await tx
          .insert(tickets)
          .values({ registrationId: registration.id, token });
      }
      confirmedRegistrationIds.push(registration.id);
    }

    return {
      status: "SUCCESSFUL",
      confirmedRegistrationIds,
      mismatch: false,
    };
  });
}

