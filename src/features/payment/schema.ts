import {
  bigint,
  index,
  pgEnum,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { id, timestamps } from "@/db/schema-helpers";
import { registrations } from "@/features/registration/schema";

export const paymentStatus = pgEnum("payment_status", [
  "PENDING",
  "SUCCESSFUL",
  "FAILED",
]);
export type PaymentStatus = (typeof paymentStatus.enumValues)[number];

export const payments = pgTable(
  "payments",
  {
    id: id(),
    providerReference: varchar("provider_reference", { length: 120 }),
    payerEmail: varchar("payer_email", { length: 320 }).notNull(),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    currency: varchar("currency", { length: 3 }).notNull().default("NGN"),
    status: paymentStatus("status").notNull().default("PENDING"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("payment_provider_reference_unique").on(
      table.providerReference,
    ),
    index("payment_status_idx").on(table.status),
  ],
);

export const paymentRegistrations = pgTable(
  "payment_registrations",
  {
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => payments.id, { onDelete: "cascade" }),
    registrationId: uuid("registration_id")
      .notNull()
      .references(() => registrations.id, { onDelete: "restrict" }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex("payment_registration_unique").on(
      table.paymentId,
      table.registrationId,
    ),
    index("payment_registration_payment_idx").on(table.paymentId),
    index("payment_registration_registration_idx").on(table.registrationId),
  ],
);
