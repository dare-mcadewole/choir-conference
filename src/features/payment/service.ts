import crypto from "crypto";
import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  inArray,
  or,
  sql,
} from "drizzle-orm";
import { getDb } from "@/db";
import { assemblies } from "@/features/assembly/schema";
import { payments, webhookEvents } from "@/features/payment/schema";
import type {
  PaystackCheckoutConfig,
  PaystackWebhookPayload,
} from "@/features/payment/types";
import {
  registrationCategories,
  registrations,
} from "@/features/registration/schema";
import { ticketTypes, tickets } from "@/features/ticket/schema";

export async function findAdminPayments(search?: string) {
  const db = getDb();
  const query = search?.trim();
  return db
    .select({
      id: payments.id,
      reference: payments.reference,
      provider: payments.provider,
      amount: payments.amount,
      currency: payments.currency,
      status: payments.status,
      verifiedAt: payments.verifiedAt,
      subaccountCode: payments.subaccountCode,
      createdAt: payments.createdAt,
      fullName: registrations.fullName,
      email: registrations.email,
      phone: registrations.phone,
      registrationCode: registrations.registrationCode,
    })
    .from(payments)
    .innerJoin(registrations, eq(payments.registrationId, registrations.id))
    .where(
      query
        ? or(
            ilike(payments.reference, `%${query}%`),
            ilike(registrations.fullName, `%${query}%`),
            ilike(registrations.email, `%${query}%`),
            ilike(registrations.phone, `%${query}%`),
            ilike(registrations.registrationCode, `%${query}%`),
          )
        : undefined,
    )
    .orderBy(desc(payments.createdAt));
}

const ACTIVE_REGISTRATION_STATUSES = [
  "PENDING_PAYMENT",
  "CONFIRMED",
] as const;

export type AssemblyBulkPaymentSummary = {
  id: string;
  name: string;
  totalRegistrations: number;
  studentRegistrations: number;
  nonStudentRegistrations: number;
  studentAmount: number;
  nonStudentAmount: number;
  amountDue: number;
};

export type BulkPaymentRates = {
  student: number;
  nonStudent: number;
  currency: string;
};

export async function findBulkPaymentSummaries() {
  const db = getDb();
  const [rateRows, assemblyRows] = await Promise.all([
    db
      .select({
        slug: ticketTypes.slug,
        price: ticketTypes.price,
        currency: ticketTypes.currency,
      })
      .from(ticketTypes),
    db
      .select({
        id: assemblies.id,
        name: assemblies.name,
        total: count(registrations.id),
        students: sql<number>`count(${registrations.id}) filter (where ${registrationCategories.slug} = 'student')`,
      })
      .from(assemblies)
      .leftJoin(
        registrations,
        and(
          eq(assemblies.id, registrations.assemblyId),
          inArray(registrations.status, ACTIVE_REGISTRATION_STATUSES),
        ),
      )
      .leftJoin(
        registrationCategories,
        eq(registrations.categoryId, registrationCategories.id),
      )
      .groupBy(assemblies.id, assemblies.name)
      .orderBy(asc(assemblies.name)),
  ]);

  const studentRate = rateRows.find((rate) => rate.slug === "student");
  const nonStudentRate = rateRows.find(
    (rate) => rate.slug === "non-student",
  );
  const rates: BulkPaymentRates = {
    student: Number(studentRate?.price ?? 0),
    nonStudent: Number(nonStudentRate?.price ?? 0),
    currency: studentRate?.currency ?? nonStudentRate?.currency ?? "NGN",
  };

  const summaries = assemblyRows
    .map((row): AssemblyBulkPaymentSummary => {
      const totalRegistrations = Number(row.total);
      const studentRegistrations = Number(row.students);
      const nonStudentRegistrations = Math.max(
        0,
        totalRegistrations - studentRegistrations,
      );
      const studentAmount = studentRegistrations * rates.student;
      const nonStudentAmount = nonStudentRegistrations * rates.nonStudent;

      return {
        id: row.id,
        name: row.name,
        totalRegistrations,
        studentRegistrations,
        nonStudentRegistrations,
        studentAmount,
        nonStudentAmount,
        amountDue: studentAmount + nonStudentAmount,
      };
    })
    .filter((row) => row.totalRegistrations > 0);

  return { assemblies: summaries, rates };
}

export type PaymentProvider = {
  verify(reference: string): Promise<{
    successful: boolean;
    amount: number;
    currency: string;
    raw: unknown;
  }>;
};

export const paystack: PaymentProvider = {
  async verify(reference) {
    const secret = process.env.PAYSTACK_SECRET_KEY;
    if (!secret) throw new Error("PAYSTACK_SECRET_KEY is not configured.");
    const response = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      { headers: { Authorization: `Bearer ${secret}` }, cache: "no-store" },
    );
    if (!response.ok) throw new Error("Paystack verification failed.");
    const body = (await response.json()) as {
      data: { status: string; amount: number; currency: string };
    };
    return {
      successful: body.data.status === "success",
      amount: body.data.amount / 100,
      currency: body.data.currency,
      raw: body,
    };
  },
};

export function verifyPaystackSignature(raw: string, signature: string | null) {
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret || !signature) return false;
  const expected = crypto
    .createHmac("sha512", secret)
    .update(raw)
    .digest("hex");
  if (signature.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
}

function paystackPublicKey() {
  return (
    process.env.NEXT_PUBLIC_PAYSTACK_KEY?.trim() ||
    process.env.PAYSTACK_PUBLIC_KEY?.trim() ||
    ""
  );
}

function requirePaystackCheckoutConfig() {
  const publicKey = paystackPublicKey();
  if (!publicKey) {
    throw new Error(
      "Online payment is not available right now. Please contact the conference team.",
    );
  }
  const subaccountCode = process.env.PAYSTACK_SUBACCOUNT_CODE?.trim();
  if (!subaccountCode) {
    throw new Error(
      "Online payment is not available right now. Please contact the conference team.",
    );
  }
  return { publicKey, subaccountCode };
}

export function assertPaystackPaymentAvailable() {
  requirePaystackCheckoutConfig();
}

export async function preparePaystackCheckout({
  email,
  amount,
  registrationId,
  currency = "NGN",
}: {
  email: string;
  amount: number;
  registrationId: string;
  currency?: string;
}): Promise<PaystackCheckoutConfig> {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error(
      "Payment is not configured yet. Please contact the conference team.",
    );
  }

  const { publicKey, subaccountCode } = requirePaystackCheckoutConfig();
  const db = getDb();
  const reference = `ACC27-${crypto.randomBytes(12).toString("hex")}`;
  await db.insert(payments).values({
    registrationId,
    provider: "paystack",
    reference,
    amount: String(amount),
    currency,
    subaccountCode,
  });

  return {
    publicKey,
    email,
    amount: Math.round(amount * 100),
    currency,
    reference,
    subaccountCode,
    metadata: {
      custom_fields: [
        {
          display_name: "Registration ID",
          variable_name: "registration_id",
          value: registrationId,
        },
      ],
    },
  };
}

export async function findPaymentByReference(reference: string) {
  const db = getDb();
  return db.query.payments.findFirst({
    where: eq(payments.reference, reference),
  });
}

export async function findSuccessfulPaymentForRegistration(
  registrationId: string,
) {
  const db = getDb();
  return db.query.payments.findFirst({
    where: and(
      eq(payments.registrationId, registrationId),
      eq(payments.status, "SUCCESSFUL"),
    ),
    columns: { id: true },
  });
}

function eventSubaccountCode(subaccount: PaystackWebhookPayload["data"]) {
  if (!subaccount?.subaccount) return null;
  if (typeof subaccount.subaccount === "string") {
    return subaccount.subaccount;
  }
  return subaccount.subaccount.subaccount_code ?? null;
}

export async function reconcileSuccessfulPayment(
  reference: string,
  eventId: string,
  payload: unknown,
) {
  const db = getDb();
  const existing = await db.query.webhookEvents.findFirst({
    where: and(
      eq(webhookEvents.provider, "paystack"),
      eq(webhookEvents.eventId, eventId),
    ),
  });
  if (existing?.processedAt) return null;

  const event = payload as PaystackWebhookPayload;
  return db.transaction(async (tx) => {
    const eventFilter = and(
      eq(webhookEvents.provider, "paystack"),
      eq(webhookEvents.eventId, eventId),
    );
    await tx
      .insert(webhookEvents)
      .values({ provider: "paystack", eventId, payload })
      .onConflictDoNothing();
    const payment = await tx.query.payments.findFirst({
      where: eq(payments.reference, reference),
    });
    if (!payment || payment.status === "SUCCESSFUL") return null;

    const eventData = event.data;
    const expectedAmount = Math.round(Number(payment.amount) * 100);
    const amountMismatch =
      typeof eventData?.amount === "number" &&
      eventData.amount !== expectedAmount;
    const currencyMismatch =
      typeof eventData?.currency === "string" &&
      eventData.currency.toUpperCase() !== payment.currency.toUpperCase();
    const statusMismatch =
      typeof eventData?.status === "string" &&
      eventData.status !== "success";

    if (amountMismatch || currencyMismatch || statusMismatch) {
      await tx
        .update(payments)
        .set({
          status: "FAILED",
          providerPayload: payload,
          updatedAt: new Date(),
        })
        .where(eq(payments.id, payment.id));
      await tx
        .update(webhookEvents)
        .set({ processedAt: new Date() })
        .where(eventFilter);
      return null;
    }

    const registration = await tx.query.registrations.findFirst({
      where: eq(registrations.id, payment.registrationId),
    });
    if (!registration || registration.status !== "PENDING_PAYMENT") return null;
    const registrationCode = `ACC27-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
    const ticketToken = crypto.randomBytes(32).toString("base64url");
    await tx
      .update(payments)
      .set({
        status: "SUCCESSFUL",
        verifiedAt: new Date(),
        providerPayload: payload,
        subaccountCode:
          payment.subaccountCode ?? eventSubaccountCode(eventData),
        updatedAt: new Date(),
      })
      .where(eq(payments.id, payment.id));
    await tx
      .update(registrations)
      .set({
        status: "CONFIRMED",
        registrationCode,
        ticketToken,
        confirmedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(registrations.id, registration.id));
    await tx
      .insert(tickets)
      .values({ registrationId: registration.id, token: ticketToken });
    await tx
      .update(webhookEvents)
      .set({ processedAt: new Date() })
      .where(eventFilter);

    return { registrationId: registration.id };
  });
}
