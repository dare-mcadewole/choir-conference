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
import {
  paymentRegistrations,
  payments,
  webhookEvents,
} from "@/features/payment/schema";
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
      registrationId: payments.registrationId,
      fullName: registrations.fullName,
      email: registrations.email,
      phone: registrations.phone,
      registrationCode: registrations.registrationCode,
    })
    .from(payments)
    .leftJoin(registrations, eq(payments.registrationId, registrations.id))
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

function buildBulkPaymentRates(
  rateRows: Array<{ slug: string; price: string; currency: string }>,
): BulkPaymentRates {
  const studentRate = rateRows.find((rate) => rate.slug === "student");
  const nonStudentRate = rateRows.find(
    (rate) => rate.slug === "non-student",
  );
  return {
    student: Number(studentRate?.price ?? 0),
    nonStudent: Number(nonStudentRate?.price ?? 0),
    currency: studentRate?.currency ?? nonStudentRate?.currency ?? "NGN",
  };
}

export type BulkPaymentMember = {
  id: string;
  fullName: string;
  status: string;
  categorySlug: string | null;
  categoryName: string | null;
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

  const rates = buildBulkPaymentRates(rateRows);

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

export class BulkPaymentsUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BulkPaymentsUnavailableError";
  }
}

export async function assertBulkPaymentsAvailable() {
  const db = getDb();
  const settings = await db.query.conference.findFirst({
    columns: { acceptPayments: true },
  });
  if (!settings?.acceptPayments) {
    throw new BulkPaymentsUnavailableError(
      "Payments are not being accepted right now. Please contact the conference team.",
    );
  }
}

export async function findBulkPaymentMembers(assemblyId: string) {
  await assertBulkPaymentsAvailable();
  const db = getDb();
  const assembly = await db.query.assemblies.findFirst({
    where: eq(assemblies.id, assemblyId),
    columns: { id: true, name: true },
  });
  if (!assembly) return null;

  const members = await db
    .select({
      id: registrations.id,
      fullName: registrations.fullName,
      status: registrations.status,
      categorySlug: registrationCategories.slug,
      categoryName: registrationCategories.name,
    })
    .from(registrations)
    .leftJoin(
      registrationCategories,
      eq(registrations.categoryId, registrationCategories.id),
    )
    .where(
      and(
        eq(registrations.assemblyId, assemblyId),
        inArray(registrations.status, ACTIVE_REGISTRATION_STATUSES),
      ),
    )
    .orderBy(asc(registrations.fullName));

  return { assembly, members };
}

export async function prepareBulkPaystackCheckout({
  assemblyId,
  registrationIds,
  email,
}: {
  assemblyId: string;
  registrationIds: string[];
  email: string;
}): Promise<PaystackCheckoutConfig> {
  await assertBulkPaymentsAvailable();

  const uniqueRegistrationIds = [...new Set(registrationIds)];
  if (!uniqueRegistrationIds.length) {
    throw new Error("Select at least one registrant to pay for.");
  }

  const db = getDb();
  const [rateRows, selectedRows] = await Promise.all([
    db
      .select({
        slug: ticketTypes.slug,
        price: ticketTypes.price,
        currency: ticketTypes.currency,
      })
      .from(ticketTypes),
    db
      .select({
        id: registrations.id,
        categorySlug: registrationCategories.slug,
      })
      .from(registrations)
      .leftJoin(
        registrationCategories,
        eq(registrations.categoryId, registrationCategories.id),
      )
      .where(
        and(
          eq(registrations.assemblyId, assemblyId),
          inArray(registrations.id, uniqueRegistrationIds),
          inArray(registrations.status, ACTIVE_REGISTRATION_STATUSES),
        ),
      ),
  ]);

  if (selectedRows.length !== uniqueRegistrationIds.length) {
    throw new Error(
      "Some selected registrants are no longer available for this assembly. Please reload and try again.",
    );
  }

  const rates = buildBulkPaymentRates(rateRows);
  const amount = selectedRows.reduce(
    (total, registration) =>
      total +
      (registration.categorySlug === "student"
        ? rates.student
        : rates.nonStudent),
    0,
  );
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("The selected registrants do not have a payable amount.");
  }

  const { publicKey, subaccountCode } = requirePaystackCheckoutConfig();
  const reference = `ACC27-${crypto.randomBytes(12).toString("hex")}`;
  await db.transaction(async (tx) => {
    const [payment] = await tx
      .insert(payments)
      .values({
        registrationId: null,
        provider: "paystack",
        reference,
        amount: String(amount),
        currency: rates.currency,
        subaccountCode,
      })
      .returning({ id: payments.id });
    if (!payment) throw new Error("Could not start payment.");
    await tx.insert(paymentRegistrations).values(
      selectedRows.map((registration) => ({
        paymentId: payment.id,
        registrationId: registration.id,
      })),
    );
  });

  return {
    publicKey,
    email,
    amount: Math.round(amount * 100),
    currency: rates.currency,
    reference,
    subaccountCode,
    metadata: {
      custom_fields: [
        {
          display_name: "Assembly",
          variable_name: "assembly_id",
          value: assemblyId,
        },
        {
          display_name: "Registrants",
          variable_name: "registrant_count",
          value: selectedRows.length,
        },
      ],
    },
  };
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

    let targetRegistrations: Array<typeof registrations.$inferSelect> = [];
    if (payment.registrationId) {
      const registration = await tx.query.registrations.findFirst({
        where: eq(registrations.id, payment.registrationId),
      });
      if (!registration || registration.status !== "PENDING_PAYMENT") {
        return null;
      }
      targetRegistrations = [registration];
    } else {
      const links = await tx
        .select({ registrationId: paymentRegistrations.registrationId })
        .from(paymentRegistrations)
        .where(eq(paymentRegistrations.paymentId, payment.id));
      if (!links.length) return null;
      const rows = await tx
        .select()
        .from(registrations)
        .where(
          inArray(
            registrations.id,
            links.map((link) => link.registrationId),
          ),
        );
      if (!rows.length) return null;
      targetRegistrations = rows.filter(
        (registration) => registration.status === "PENDING_PAYMENT",
      );
    }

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

    const confirmedRegistrationIds: string[] = [];
    for (const registration of targetRegistrations) {
      const registrationCode = `ACC27-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
      const ticketToken = crypto.randomBytes(32).toString("base64url");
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
      confirmedRegistrationIds.push(registration.id);
    }

    await tx
      .update(webhookEvents)
      .set({ processedAt: new Date() })
      .where(eventFilter);

    return { registrationIds: confirmedRegistrationIds };
  });
}
