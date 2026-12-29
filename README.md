# All Choirs' Conference 2027

Production-oriented registration, ticketing, payment and conference-management foundation built with Next.js, TypeScript, PostgreSQL and Drizzle.

## Run locally

1. Copy `.env.example` to `.env.local` and set `DATABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_API_KEY`, and `ADMIN_EMAILS`. `ADMIN_EMAILS` is a comma-separated allowlist of administrator email addresses. Add the Resend and CGACPay values only when those integrations are enabled.
2. Install dependencies with `npm install`.
3. Generate and apply the database migration: `npm run db:generate && npm run db:migrate`.
4. Load the initial settings, families, pricing, categories, positions and academic levels: `npm run db:seed`.
5. Create or invite administrator accounts in Supabase Auth. Disable public sign-ups and only list trusted administrator addresses in `ADMIN_EMAILS`.
6. Add real assemblies from the protected administration area before opening registration.
7. Start the app with `npm run dev`.

The system deliberately does not invent event dates, venues, speakers or assemblies. These are runtime-managed records.

## Security notes

- Registration lookup uses normalized contact data, rate-limits requests, and returns no registrant data for current registrations.
- Pricing, family assignment, duplicate checks and confirmation occur server-side.
- Admin routes use Supabase Auth sessions and require an email in the server-side `ADMIN_EMAILS` allowlist. Family-to-assembly assignment actions verify the session and allowlist again.
- Never expose a Supabase service-role key to the browser; this integration only uses the public anon key and server-verified user sessions.
- Checkout is hosted by CGACPay and initialized from the server through `@mycgac/pay`. The browser only follows the authorization URL returned by our server.
- Payment confirmation requires server-side verification. The callback, signed webhook and explicit status checks compare the verified reference, amount, currency and local payment, then confirm registrations once in a transaction.
- The CGACPay webhook verifies its timestamp and HMAC-SHA256 signature before using the event. The event triggers verification with CGACPay; its payload never directly confirms a payment.
- Online payment requires `CGACPAY_API_KEY`, `CGACPAY_WEBHOOK_SECRET`, `CGACPAY_DESTINATION`, and the `/api/payments/callback` and `/api/payments/webhook` URLs registered for the configured application origin.
- Ticket QR values are opaque verification URLs, never attendee PII.

Complete the remaining admin CRUD routes before production. Admin access fails closed when Supabase configuration or the allowlist is missing.
