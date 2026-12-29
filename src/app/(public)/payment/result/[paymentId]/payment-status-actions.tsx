"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { checkPaymentStatus } from "@/features/payment/actions";

export function PaymentStatusActions({ paymentId }: { paymentId: string }) {
  const router = useRouter();
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function checkStatus() {
    if (checking) return;
    setChecking(true);
    setError(null);
    try {
      const response = await checkPaymentStatus(paymentId);
      if (!response.ok) {
        setError(response.error);
        return;
      }
      router.refresh();
    } catch {
      setError("We could not check this payment. Please try again.");
    } finally {
      setChecking(false);
    }
  }

  return (
    <div className="space-y-3">
      <Button
        type="button"
        variant="secondary"
        size="lg"
        className="w-full"
        loading={checking}
        loadingText="Checking payment..."
        onClick={() => void checkStatus()}
      >
        <RefreshCw size={17} /> Check payment status
      </Button>
      {error && (
        <p role="alert" className="text-sm text-rose-700">
          {error}
        </p>
      )}
    </div>
  );
}
