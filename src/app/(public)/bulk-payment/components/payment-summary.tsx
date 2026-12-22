"use client";

import { Button } from "@/components/ui/button";
import type { BulkPaymentRates } from "@/features/payment/service";
import { formatCurrency } from "@/lib/utils";

export type BulkCheckoutStatus =
  | "idle"
  | "confirming"
  | "confirmed"
  | "delayed";

type Props = {
  assemblyName: string | null;
  totalRegistrants: number;
  selectedCount: number;
  selectedStudentCount: number;
  selectedNonStudentCount: number;
  selectedStudentAmount: number;
  selectedNonStudentAmount: number;
  amountDue: number;
  rates: BulkPaymentRates;
  checkoutStatus: BulkCheckoutStatus;
  isStartingPayment: boolean;
  canPay: boolean;
  paymentError: string | null;
  paymentNotice: string | null;
  onProceed: () => void;
};

export function PaymentSummary({
  assemblyName,
  totalRegistrants,
  selectedCount,
  selectedStudentCount,
  selectedNonStudentCount,
  selectedStudentAmount,
  selectedNonStudentAmount,
  amountDue,
  rates,
  checkoutStatus,
  isStartingPayment,
  canPay,
  paymentError,
  paymentNotice,
  onProceed,
}: Props) {
  const isDelayed = checkoutStatus === "delayed";
  const isConfirming = checkoutStatus === "confirming";
  const isConfirmed = checkoutStatus === "confirmed";
  const loading = isStartingPayment || isConfirming;
  const buttonDisabled =
    !assemblyName ||
    loading ||
    isConfirmed ||
    (!isDelayed && (selectedCount === 0 || !canPay));

  return (
    <aside
      className="
        flex flex-col justify-between rounded-2xl bg-primary-950 p-6 text-white
        shadow-xl shadow-primary-950/20 sm:p-7
      "
    >
      <div>
        <p className="text-[10px] font-bold uppercase tracking-[.22em] text-secondary">
          Expected amount
        </p>
        <p className="mt-1 font-semibold text-4xl leading-none text-secondary">
          {assemblyName && selectedCount > 0
            ? formatCurrency(amountDue, rates.currency)
            : "—"}
        </p>
        <p className="mt-3 text-xs leading-5 text-white/60">
          {assemblyName
            ? selectedCount > 0
              ? `${selectedCount} of ${totalRegistrants} active registrant${
                  totalRegistrants === 1 ? "" : "s"
                } selected under ${assemblyName}.`
              : `Select registrants under ${assemblyName} to calculate the amount due.`
            : "Select an assembly to calculate its total."}
        </p>

        <div className="mt-6 space-y-2 border-t border-white/10 pt-5 text-xs">
          <div className="flex justify-between gap-4 text-white/60">
            <span>Students ({selectedStudentCount})</span>
            <span className="font-semibold text-white">
              {formatCurrency(selectedStudentAmount, rates.currency)}
            </span>
          </div>
          <div className="flex justify-between gap-4 text-white/60">
            <span>Non-students ({selectedNonStudentCount})</span>
            <span className="font-semibold text-white">
              {formatCurrency(selectedNonStudentAmount, rates.currency)}
            </span>
          </div>
          <div className="border-t border-white/10 pt-2 text-[11px] text-white/45">
            Student {formatCurrency(rates.student, rates.currency)} ·
            Non-student {formatCurrency(rates.nonStudent, rates.currency)}
          </div>
        </div>
      </div>

      <div>
        <Button
          type="button"
          variant="secondary"
          size="lg"
          className="mt-6 w-full"
          disabled={buttonDisabled}
          loading={loading}
          loadingText={
            isConfirming ? "Confirming payment..." : "Opening checkout..."
          }
          onClick={onProceed}
        >
          {isDelayed
            ? "Check payment status"
            : isConfirmed
              ? "Payment confirmed"
              : "Proceed to payment"}
        </Button>
        {paymentError && (
          <p role="alert" className="mt-3 text-xs leading-5 text-rose-200">
            {paymentError}
          </p>
        )}
        {paymentNotice && (
          <p
            role="status"
            className={`mt-3 text-xs leading-5 ${
              isConfirmed ? "text-secondary" : "text-white/65"
            }`}
          >
            {paymentNotice}
          </p>
        )}
      </div>
    </aside>
  );
}
