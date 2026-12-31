import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import * as paymentService from "@/features/payment/service";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const paymentId = request.nextUrl.searchParams.get("payment");
  if (
    !paymentId ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      paymentId,
    )
  ) {
    return NextResponse.redirect(new URL("/payment", request.url));
  }

  try {
    const payment = await paymentService.findPaymentResult(paymentId);
    if (!payment) {
      return NextResponse.redirect(new URL("/payment", request.url));
    }
    await paymentService.verifyPayment(paymentId);
  } catch (error) {
    console.error("Could not verify CGACPay callback.", { paymentId, error });
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  return NextResponse.redirect(
    new URL(`/payment/result/${paymentId}`, appUrl ?? request.url),
    303,
  );
}
