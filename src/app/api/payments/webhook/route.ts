import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import * as paymentService from "@/features/payment/service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const TOLERANCE_SECONDS = 300;

const webhookSchema = z.object({
  eventId: z.string().min(1).max(160),
  event: z.enum(["payment.success", "payment.failed"]),
  data: z.object({
    reference: z.string().min(1).max(120),
  }),
});

function validSignature(rawBody: string, timestamp: string, signature: string) {
  const secret = process.env.CGACPAY_WEBHOOK_SECRET?.trim();
  if (!secret || !/^[0-9a-f]{64}$/i.test(signature)) return false;

  const expected = createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`)
    .digest();
  const provided = Buffer.from(signature, "hex");
  return (
    provided.length === expected.length &&
    timingSafeEqual(provided, expected)
  );
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  const eventId = request.headers.get("x-cgacpay-event-id");
  const timestamp = request.headers.get("x-cgacpay-timestamp");
  const signature = request.headers.get("x-cgacpay-signature");

  if (!eventId || !timestamp || !signature) {
    return new NextResponse("Missing CGACPay signature headers", {
      status: 400,
    });
  }

  const timestampSeconds = Number(timestamp);
  if (
    !Number.isInteger(timestampSeconds) ||
    Math.abs(Math.floor(Date.now() / 1000) - timestampSeconds) >
      TOLERANCE_SECONDS
  ) {
    return new NextResponse("Stale or invalid timestamp", { status: 400 });
  }

  if (!process.env.CGACPAY_WEBHOOK_SECRET?.trim()) {
    console.error("CGACPay webhook secret is not configured.");
    return new NextResponse("Webhook is not configured", { status: 500 });
  }
  if (!validSignature(rawBody, timestamp, signature)) {
    return new NextResponse("Invalid signature", { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return new NextResponse("Invalid JSON", { status: 400 });
  }

  const parsed = webhookSchema.safeParse(payload);
  if (!parsed.success || parsed.data.eventId !== eventId) {
    return new NextResponse("Invalid event", { status: 400 });
  }

  try {
    const paymentId = await paymentService.findPaymentIdByProviderReference(
      parsed.data.data.reference,
    );
    if (!paymentId) {
      return NextResponse.json({ received: true, ignored: true });
    }

    // The signed event is only a trigger. Provider verification remains the
    // authority, and reconciliation is idempotent for duplicate deliveries.
    await paymentService.verifyPayment(paymentId);
    return NextResponse.json({ received: true });
  } catch (error) {
    console.error("CGACPay webhook processing failed.", {
      eventId,
      error,
    });
    return new NextResponse("Temporary processing failure", { status: 500 });
  }
}
