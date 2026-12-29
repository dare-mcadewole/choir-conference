CREATE TABLE "payment_registrations" (
	"payment_id" uuid NOT NULL,
	"registration_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "payments" ALTER COLUMN "registration_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "payment_registrations" ADD CONSTRAINT "payment_registrations_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_registrations" ADD CONSTRAINT "payment_registrations_registration_id_registrations_id_fk" FOREIGN KEY ("registration_id") REFERENCES "public"."registrations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "payment_registration_unique" ON "payment_registrations" USING btree ("payment_id","registration_id");--> statement-breakpoint
CREATE INDEX "payment_registration_payment_idx" ON "payment_registrations" USING btree ("payment_id");--> statement-breakpoint
CREATE INDEX "payment_registration_registration_idx" ON "payment_registrations" USING btree ("registration_id");