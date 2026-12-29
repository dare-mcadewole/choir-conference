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
  assertPaymentServiceConfigured,
  initializeCgacpayPayment,
  verifyCgacpayPayment,
} from "@/features/payment/cgacpay";
import { toMinorUnits } from "@/features/payment/money";
import { reconcilePayment } from "@/features/payment/reconcile";
import {
  paymentRegistrations,
  payments,
  type PaymentStatus,
} from "@/features/payment/schema";
import {
  registrationCategories,
  registrations,
} from "@/features/registration/schema";
import { ticketTypes } from "@/features/ticket/schema";
import * as emailService from "@/features/email/service";

const PAYABLE_REGISTRATION_STATUSES = ["PENDING_PAYMENT"] as const;
const ACTIVE_REGISTRATION_STATUSES = [
  "PENDING_PAYMENT",
  "CONFIRMED",
] as const;

export class PaymentsUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PaymentsUnavailableError";
  }
}

export async function assertPaymentsAvailable() {
  const db = getDb();
  const settings = await db.query.conference.findFirst({
    columns: { acceptPayments: true },
  });
  if (!settings?.acceptPayments) {
    throw new PaymentsUnavailableError(
      "Payments are not being accepted right now. Please contact the conference team.",
    );
  }
  assertPaymentServiceConfigured();
}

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

export async function findBulkPaymentMembers(assemblyId: string) {
  await assertPaymentsAvailable();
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
        inArray(registrations.status, PAYABLE_REGISTRATION_STATUSES),
      ),
    )
    .orderBy(asc(registrations.fullName));

  return { assembly, members };
}

export type StartPaymentResult =
  | { kind: "redirect"; authorizationUrl: string }
  | { kind: "result"; paymentId: string };

type PaymentRequest = {
  registrationIds: string[];
  email: string;
  assemblyId?: string;
};

async function preparePaymentAttempt({
  registrationIds,
  assemblyId,
  email,
}: PaymentRequest) {
  const uniqueRegistrationIds = [...new Set(registrationIds)];
  if (!uniqueRegistrationIds.length) {
    throw new Error("Select at least one registrant to pay for.");
  }

  const db = getDb();
  return db.transaction(async (tx) => {
    const selected = await tx
      .select({
        id: registrations.id,
        status: registrations.status,
        assemblyId: registrations.assemblyId,
        categoryId: registrations.categoryId,
      })
      .from(registrations)
      .where(inArray(registrations.id, uniqueRegistrationIds))
      .orderBy(asc(registrations.id))
      .for("update");

    if (selected.length !== uniqueRegistrationIds.length) {
      throw new Error(
        "Some selected registrants are no longer available. Please reload and try again.",
      );
    }
    if (assemblyId && selected.some((row) => row.assemblyId !== assemblyId)) {
      throw new Error(
        "Some selected registrants are no longer available for this assembly. Please reload and try again.",
      );
    }
    if (
      selected.some(
        (row) =>
          !PAYABLE_REGISTRATION_STATUSES.includes(
            row.status as (typeof PAYABLE_REGISTRATION_STATUSES)[number],
          ),
      )
    ) {
      throw new Error(
        "Some selected registrants are already confirmed or can no longer be paid for.",
      );
    }

    const openLinks = await tx
      .select({
        paymentId: payments.id,
        registrationId: paymentRegistrations.registrationId,
      })
      .from(paymentRegistrations)
      .innerJoin(payments, eq(payments.id, paymentRegistrations.paymentId))
      .where(
        and(
          inArray(
            paymentRegistrations.registrationId,
            uniqueRegistrationIds,
          ),
          eq(payments.status, "PENDING"),
        ),
      );

    if (openLinks.length) {
      const openPaymentIds = [...new Set(openLinks.map((link) => link.paymentId))];
      if (openPaymentIds.length > 1) {
        return { kind: "conflict" as const, paymentId: openPaymentIds[0] };
      }
      const openPaymentId = openPaymentIds[0];
      const openRegistrationIds = openLinks
        .filter((link) => link.paymentId === openPaymentId)
        .map((link) => link.registrationId)
        .sort();
      const requested = [...uniqueRegistrationIds].sort();
      if (
        openRegistrationIds.length === requested.length &&
        openRegistrationIds.every((id, index) => id === requested[index])
      ) {
        return { kind: "existing" as const, paymentId: openPaymentId };
      }
      return { kind: "conflict" as const, paymentId: openPaymentId };
    }

    const [categoryRows, ticketTypeRows] = await Promise.all([
      tx
        .select({
          id: registrationCategories.id,
          slug: registrationCategories.slug,
        })
        .from(registrationCategories),
      tx
        .select({
          slug: ticketTypes.slug,
          price: ticketTypes.price,
          currency: ticketTypes.currency,
          active: ticketTypes.active,
        })
        .from(ticketTypes),
    ]);
    const categorySlugs = new Map(
      categoryRows.map((category) => [category.id, category.slug]),
    );
    const ticketTypesBySlug = new Map(
      ticketTypeRows.map((ticketType) => [ticketType.slug, ticketType]),
    );

    let amountMinor = 0;
    let currency: string | null = null;
    for (const registration of selected) {
      const categorySlug = categorySlugs.get(registration.categoryId);
      const ticketType = ticketTypesBySlug.get(
        categorySlug === "student" ? "student" : "non-student",
      );
      if (!ticketType?.active) {
        throw new Error("The required ticket type is unavailable.");
      }
      if (currency && currency !== ticketType.currency) {
        throw new Error("The selected registrants use different currencies.");
      }
      currency = ticketType.currency;
      amountMinor += toMinorUnits(ticketType.price, ticketType.currency);
    }
    if (!currency || amountMinor <= 0) {
      throw new Error("The selected registrants do not have a payable amount.");
    }

    const [payment] = await tx
      .insert(payments)
      .values({ amountMinor, currency, payerEmail: email })
      .returning({ id: payments.id });
    if (!payment) throw new Error("Could not start payment.");

    await tx.insert(paymentRegistrations).values(
      selected.map((registration) => ({
        paymentId: payment.id,
        registrationId: registration.id,
      })),
    );

    return { kind: "created" as const, paymentId: payment.id };
  });
}

async function verifyAndReconcile(paymentId: string): Promise<PaymentStatus> {
  const db = getDb();
  const payment = await db.query.payments.findFirst({
    where: eq(payments.id, paymentId),
  });
  if (!payment) throw new Error("Payment was not found.");
  if (payment.status !== "PENDING" || !payment.providerReference) {
    return payment.status;
  }

  const transaction = await verifyCgacpayPayment(payment.providerReference);
  const outcome = await reconcilePayment(payment.id, transaction);

  await Promise.all(
    outcome.confirmedRegistrationIds.map((registrationId) =>
      emailService
        .sendRegistrationConfirmationEmail(registrationId, {
          type: "payment-confirmation",
        })
        .catch((error) => {
          console.error(
            "Could not send the registration confirmation email.",
            error,
          );
        }),
    ),
  );

  return outcome.status;
}

async function initializeAndResolve(
  paymentId: string,
): Promise<StartPaymentResult> {
  const db = getDb();
  const payment = await db.query.payments.findFirst({
    where: eq(payments.id, paymentId),
  });
  if (!payment) throw new Error("Payment was not found.");

  const initialized = await initializeCgacpayPayment({
    paymentId: payment.id,
    email: payment.payerEmail,
    amountMinor: payment.amountMinor,
    currency: payment.currency,
  });

  const [saved] = await db
    .update(payments)
    .set({
      providerReference: initialized.reference,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(payments.id, payment.id),
        or(
          eq(payments.providerReference, initialized.reference),
          sql`${payments.providerReference} is null`,
        ),
      ),
    )
    .returning({ id: payments.id });
  if (!saved) {
    throw new Error("Payment state changed while starting checkout.");
  }

  if (initialized.status === "success") {
    await verifyAndReconcile(payment.id);
    return { kind: "result", paymentId: payment.id };
  }
  if (
    initialized.authorizationUrl &&
    ["pending", "initializing", "processing"].includes(initialized.status)
  ) {
    return {
      kind: "redirect",
      authorizationUrl: initialized.authorizationUrl,
    };
  }
  if (initialized.status === "failed" || initialized.status === "abandoned") {
    await verifyAndReconcile(payment.id);
  }
  return { kind: "result", paymentId: payment.id };
}

async function startPayment(
  request: PaymentRequest,
): Promise<StartPaymentResult> {
  await assertPaymentsAvailable();
  const prepared = await preparePaymentAttempt(request);

  if (prepared.kind === "conflict") {
    return { kind: "result", paymentId: prepared.paymentId };
  }

  const db = getDb();
  const payment = await db.query.payments.findFirst({
    where: eq(payments.id, prepared.paymentId),
  });
  if (!payment) throw new Error("Payment was not found.");

  if (payment.providerReference) {
    const status = await verifyAndReconcile(payment.id);
    if (status !== "PENDING") {
      return { kind: "result", paymentId: payment.id };
    }
  }

  return initializeAndResolve(payment.id);
}

export async function startRegistrationPayment(registrationId: string) {
  const db = getDb();
  const registration = await db.query.registrations.findFirst({
    where: eq(registrations.id, registrationId),
    columns: { id: true, email: true },
  });
  if (!registration) throw new Error("Registration was not found.");

  return startPayment({
    registrationIds: [registration.id],
    email: registration.email,
  });
}

export async function startBulkPayment({
  assemblyId,
  registrationIds,
  email,
}: {
  assemblyId: string;
  registrationIds: string[];
  email: string;
}) {
  await assertPaymentsAvailable();
  const db = getDb();
  const settings = await db.query.conference.findFirst({
    columns: { minBulkPaymentAttendees: true },
  });
  const minimum = Math.max(1, settings?.minBulkPaymentAttendees ?? 1);
  if (new Set(registrationIds).size < minimum) {
    throw new Error(
      `Select at least ${minimum} registrant${minimum === 1 ? "" : "s"} for a bulk payment.`,
    );
  }
  return startPayment({ assemblyId, registrationIds, email });
}

export async function verifyPayment(paymentId: string) {
  const db = getDb();
  const payment = await db.query.payments.findFirst({
    where: eq(payments.id, paymentId),
  });
  if (!payment) throw new Error("Payment was not found.");
  const status = await verifyAndReconcile(payment.id);
  return { status };
}

export async function findPaymentIdByProviderReference(reference: string) {
  const db = getDb();
  const payment = await db.query.payments.findFirst({
    where: eq(payments.providerReference, reference),
    columns: { id: true },
  });
  return payment?.id ?? null;
}

export async function findPaymentResult(paymentId: string) {
  const db = getDb();
  const payment = await db.query.payments.findFirst({
    where: eq(payments.id, paymentId),
  });
  if (!payment) return null;

  const registrants = await db
    .select({
      id: registrations.id,
      fullName: registrations.fullName,
      registrationCode: registrations.registrationCode,
      assemblyId: registrations.assemblyId,
      assemblyName: assemblies.name,
      status: registrations.status,
    })
    .from(paymentRegistrations)
    .innerJoin(
      registrations,
      eq(paymentRegistrations.registrationId, registrations.id),
    )
    .leftJoin(assemblies, eq(registrations.assemblyId, assemblies.id))
    .where(eq(paymentRegistrations.paymentId, payment.id));

  return { payment, registrants };
}

export async function findAdminPayments(search?: string) {
  const db = getDb();
  const query = search?.trim();
  const matchingPaymentIds = query
    ? db
        .select({ id: paymentRegistrations.paymentId })
        .from(paymentRegistrations)
        .innerJoin(
          registrations,
          eq(paymentRegistrations.registrationId, registrations.id),
        )
        .where(
          or(
            ilike(registrations.fullName, `%${query}%`),
            ilike(registrations.email, `%${query}%`),
            ilike(registrations.phone, `%${query}%`),
            ilike(registrations.registrationCode, `%${query}%`),
          ),
        )
    : null;

  const rows = await db
    .select({
      id: payments.id,
      providerReference: payments.providerReference,
      amountMinor: payments.amountMinor,
      currency: payments.currency,
      status: payments.status,
      paidAt: payments.paidAt,
      createdAt: payments.createdAt,
    })
    .from(payments)
    .where(
      query
        ? or(
            ilike(payments.providerReference, `%${query}%`),
            inArray(payments.id, matchingPaymentIds!),
          )
        : undefined,
    )
    .orderBy(desc(payments.createdAt));
  if (!rows.length) return [];

  const links = await db
    .select({
      paymentId: paymentRegistrations.paymentId,
      id: registrations.id,
      fullName: registrations.fullName,
      email: registrations.email,
      phone: registrations.phone,
      registrationCode: registrations.registrationCode,
    })
    .from(paymentRegistrations)
    .innerJoin(
      registrations,
      eq(paymentRegistrations.registrationId, registrations.id),
    )
    .where(
      inArray(
        paymentRegistrations.paymentId,
        rows.map((payment) => payment.id),
      ),
    );

  return rows.map((payment) => ({
    ...payment,
    registrants: links.filter((link) => link.paymentId === payment.id),
  }));
}
