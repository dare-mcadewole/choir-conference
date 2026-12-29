import "server-only";

import {
  CGACPay,
  isCGACPayError,
  type Transaction,
} from "@mycgac/pay";

export class PaymentUnavailableError extends Error {
  constructor(
    message = "Online payment is not available right now. Please contact the conference team.",
  ) {
    super(message);
    this.name = "PaymentUnavailableError";
  }
}

export class PaymentServiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PaymentServiceError";
  }
}

function paymentApiConfig() {
  const apiKey = process.env.CGACPAY_API_KEY?.trim();
  if (!apiKey) throw new PaymentUnavailableError();

  return {
    apiKey,
    baseUrl: process.env.CGACPAY_BASE_URL?.trim() || undefined,
  };
}

function paymentCheckoutConfig() {
  const api = paymentApiConfig();
  const destination = process.env.CGACPAY_DESTINATION?.trim();
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (!destination || !appUrl) throw new PaymentUnavailableError();

  let callbackOrigin: URL;
  try {
    callbackOrigin = new URL(appUrl);
  } catch {
    throw new PaymentUnavailableError();
  }
  if (
    !["http:", "https:"].includes(callbackOrigin.protocol) ||
    (process.env.NODE_ENV === "production" &&
      callbackOrigin.protocol !== "https:")
  ) {
    throw new PaymentUnavailableError();
  }

  return { ...api, destination, appUrl: callbackOrigin };
}

export function assertPaymentServiceConfigured() {
  paymentCheckoutConfig();
}

function client() {
  const { apiKey, baseUrl } = paymentApiConfig();
  try {
    return new CGACPay({ apiKey, baseUrl });
  } catch (error) {
    if (isCGACPayError(error)) {
      console.error("CGACPay is not configured correctly.", {
        code: error.code,
        requestId: error.requestId,
      });
    }
    throw new PaymentUnavailableError();
  }
}

function logProviderError(operation: string, error: unknown) {
  if (isCGACPayError(error)) {
    console.error(`CGACPay ${operation} failed.`, {
      code: error.code,
      statusCode: error.statusCode,
      requestId: error.requestId,
    });
    return error.code;
  }
  console.error(`CGACPay ${operation} failed.`, error);
  return null;
}

function callbackUrl(paymentId: string) {
  const url = new URL("/api/payments/callback", paymentCheckoutConfig().appUrl);
  url.searchParams.set("payment", paymentId);
  return url.toString();
}

export async function initializeCgacpayPayment({
  paymentId,
  email,
  amountMinor,
  currency,
}: {
  paymentId: string;
  email: string;
  amountMinor: number;
  currency: string;
}) {
  const { destination } = paymentCheckoutConfig();
  try {
    return await client().transactions.initialize(
      {
        email,
        amount: amountMinor,
        currency,
        destination,
        externalEntityId: paymentId,
        callbackUrl: callbackUrl(paymentId),
        metadata: { paymentId },
      },
      { idempotencyKey: paymentId },
    );
  } catch (error) {
    const code = logProviderError("initialization", error);
    if (code === "RATE_LIMITED") {
      throw new PaymentServiceError(
        "The payment service is busy. Please wait a moment and try again.",
      );
    }
    if (code === "INVALID_CONFIGURATION" || code === "INVALID_API_KEY") {
      throw new PaymentUnavailableError();
    }
    throw new PaymentServiceError(
      "We could not start your payment. Please try again.",
    );
  }
}

export async function verifyCgacpayPayment(
  reference: string,
): Promise<Transaction> {
  try {
    return await client().transactions.verify(reference);
  } catch (error) {
    const code = logProviderError("verification", error);
    if (code === "RATE_LIMITED") {
      throw new PaymentServiceError(
        "Payment status checks are busy. Please try again shortly.",
      );
    }
    if (code === "INVALID_CONFIGURATION" || code === "INVALID_API_KEY") {
      throw new PaymentUnavailableError();
    }
    throw new PaymentServiceError(
      "We could not confirm this payment with the payment service. Please try again.",
    );
  }
}
