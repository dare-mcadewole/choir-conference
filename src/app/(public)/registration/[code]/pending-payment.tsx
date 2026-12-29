"use client";

import { useState } from "react";
import { CreditCard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { retryRegistrationPayment } from "@/features/registration/actions";

export function PendingRegistrationPayment({
  registrationId,
}: {
  registrationId: string;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function continueToPayment() {
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      const response = await retryRegistrationPayment(registrationId);
      if (!response.ok) {
        setError(response.error);
        setLoading(false);
        return;
      }
      if (response.result.kind === "redirect") {
        window.location.assign(response.result.authorizationUrl);
        return;
      }
      window.location.assign(`/payment/result/${response.result.paymentId}`);
    } catch {
      setError("Payment could not be started. Please try again.");
      setLoading(false);
    }
  }

  return (
    <div className="space-y-3">
      <Button
        type="button"
        variant="secondary"
        size="lg"
        className="w-full"
        loading={loading}
        loadingText="Opening checkout..."
        onClick={() => void continueToPayment()}
      >
        <CreditCard size={17} /> Continue to payment
      </Button>
      {error && (
        <p role="alert" className="text-sm text-rose-700">
          {error}
        </p>
      )}
    </div>
  );
}
