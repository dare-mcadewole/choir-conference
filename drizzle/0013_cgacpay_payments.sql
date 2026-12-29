DROP TABLE "payment_registrations";
--> statement-breakpoint
DROP TABLE "payments";
--> statement-breakpoint
DROP TABLE "payment_webhook_events";
--> statement-breakpoint
DROP TYPE "payment_status";
--> statement-breakpoint
CREATE TYPE "payment_status" AS ENUM('PENDING', 'SUCCESSFUL', 'FAILED');
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provider_reference" varchar(120),
	"payer_email" varchar(320) NOT NULL,
	"amount_minor" bigint NOT NULL,
	"currency" varchar(3) DEFAULT 'NGN' NOT NULL,
	"status" "payment_status" DEFAULT 'PENDING' NOT NULL,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payment_registrations" (
	"payment_id" uuid NOT NULL,
	"registration_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "payment_registrations" ADD CONSTRAINT "payment_registrations_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "payment_registrations" ADD CONSTRAINT "payment_registrations_registration_id_registrations_id_fk" FOREIGN KEY ("registration_id") REFERENCES "public"."registrations"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "payment_provider_reference_unique" ON "payments" USING btree ("provider_reference");
--> statement-breakpoint
CREATE INDEX "payment_status_idx" ON "payments" USING btree ("status");
--> statement-breakpoint
CREATE UNIQUE INDEX "payment_registration_unique" ON "payment_registrations" USING btree ("payment_id","registration_id");
--> statement-breakpoint
CREATE INDEX "payment_registration_payment_idx" ON "payment_registrations" USING btree ("payment_id");
--> statement-breakpoint
CREATE INDEX "payment_registration_registration_idx" ON "payment_registrations" USING btree ("registration_id");
