"use client";

import { useEffect, useRef, useState } from "react";
import {
  checkBulkPaymentStatus,
  startBulkPaymentCheckout,
} from "@/features/payment/actions";
import { openPaystackCheckout } from "@/features/payment/checkout";
import type { BulkCheckoutStatus } from "./payment-summary";

const PAYMENT_POLL_INTERVAL_MS = 1500;
const PAYMENT_POLL_ATTEMPTS = 40;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function useBulkPaymentCheckout({
  assemblyId,
  registrationIds,
  email,
  onConfirmed,
}: {
  assemblyId: string;
  registrationIds: string[];
  email: string;
  onConfirmed: () => void;
}) {
  const [checkoutStatus, setCheckoutStatus] =
    useState<BulkCheckoutStatus>("idle");
  const [isStartingPayment, setIsStartingPayment] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [paymentNotice, setPaymentNotice] = useState<string | null>(null);
  const [pendingPayment, setPendingPayment] = useState<{
    reference: string;
    count: number;
  } | null>(null);
  const attemptRef = useRef(0);

  useEffect(() => {
    return () => {
      attemptRef.current += 1;
    };
  }, []);

  async function confirmPayment(
    attempt: number,
    reference: string,
    count: number,
  ) {
    for (let index = 0; index < PAYMENT_POLL_ATTEMPTS; index += 1) {
      if (attempt !== attemptRef.current) return;
      try {
        const response = await checkBulkPaymentStatus(reference);
        if (attempt !== attemptRef.current) return;
        if (!response.ok) {
          setCheckoutStatus("delayed");
          setPaymentNotice(response.error);
          return;
        }
        if (response.status === "SUCCESSFUL") {
          setCheckoutStatus("confirmed");
          setPendingPayment(null);
          setPaymentNotice(
            `Payment confirmed for ${count} selected registrant${
              count === 1 ? "" : "s"
            }.`,
          );
          onConfirmed();
          return;
        }
        if (response.status === "FAILED") {
          setCheckoutStatus("idle");
          setPendingPayment(null);
          setPaymentError("Your payment failed. Please try again.");
          return;
        }
      } catch {
        if (attempt !== attemptRef.current) return;
        setCheckoutStatus("delayed");
        setPaymentNotice(
          "We could not check your payment status. Please try again.",
        );
        return;
      }
      await wait(PAYMENT_POLL_INTERVAL_MS);
    }
    if (attempt !== attemptRef.current) return;
    setCheckoutStatus("delayed");
    setPaymentNotice(
      "We haven’t received confirmation from Paystack yet. If you completed payment, check again in a moment.",
    );
  }

  async function startPayment() {
    if (checkoutStatus === "delayed" && pendingPayment) {
      setPaymentError(null);
      setPaymentNotice(null);
      setCheckoutStatus("confirming");
      await confirmPayment(
        attemptRef.current,
        pendingPayment.reference,
        pendingPayment.count,
      );
      return;
    }
    if (checkoutStatus === "confirming" || isStartingPayment) return;
    if (!assemblyId || !registrationIds.length) return;
    if (!EMAIL_PATTERN.test(email.trim())) {
      setPaymentError("Enter a valid email address for your receipt.");
      return;
    }

    setPaymentError(null);
    setPaymentNotice(null);
    setIsStartingPayment(true);
    const attempt = attemptRef.current + 1;
    attemptRef.current = attempt;
    const count = registrationIds.length;

    try {
      const response = await startBulkPaymentCheckout({
        assemblyId,
        registrationIds,
        email: email.trim(),
      });
      if (attempt !== attemptRef.current) return;
      if (!response.ok) {
        setIsStartingPayment(false);
        setPaymentError(response.error);
        return;
      }

      await openPaystackCheckout(response.checkout, {
        shouldOpen: () => attempt === attemptRef.current,
        onLoad: () => {
          if (attempt === attemptRef.current) setIsStartingPayment(false);
        },
        onSuccess: (reference) => {
          if (attempt !== attemptRef.current) return;
          setIsStartingPayment(false);
          setPendingPayment({ reference, count });
          setCheckoutStatus("confirming");
          void confirmPayment(attempt, reference, count);
        },
        onCancel: () => {
          if (attempt !== attemptRef.current) return;
          setIsStartingPayment(false);
          setCheckoutStatus("idle");
          setPaymentNotice(
            "Payment was not completed. You can try again whenever you are ready.",
          );
        },
        onError: (message) => {
          if (attempt !== attemptRef.current) return;
          setIsStartingPayment(false);
          setPaymentError(message);
        },
      });
    } catch (error) {
      if (attempt !== attemptRef.current) return;
      setIsStartingPayment(false);
      setPaymentError(
        error instanceof Error
          ? error.message
          : "Payment could not be started.",
      );
    }
  }

  function resetPayment() {
    attemptRef.current += 1;
    setCheckoutStatus("idle");
    setIsStartingPayment(false);
    setPaymentError(null);
    setPaymentNotice(null);
    setPendingPayment(null);
  }

  function clearPaymentMessages() {
    setPaymentError(null);
    setPaymentNotice(null);
  }

  const isPaymentLocked =
    checkoutStatus === "confirming" ||
    checkoutStatus === "delayed" ||
    isStartingPayment;

  return {
    checkoutStatus,
    isStartingPayment,
    isPaymentLocked,
    paymentError,
    paymentNotice,
    startPayment,
    resetPayment,
    clearPaymentMessages,
  };
}
