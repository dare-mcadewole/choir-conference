import Link from "next/link";
import { notFound } from "next/navigation";
import {
  CheckCircle2,
  Clock3,
  ReceiptText,
  XCircle,
} from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import * as paymentService from "@/features/payment/service";
import { formatCurrency } from "@/lib/utils";
import { createMetadata } from "@/lib/seo";
import { PaymentStatusActions } from "./payment-status-actions";

export const dynamic = "force-dynamic";

export const metadata = createMetadata({
  title: "Payment status",
  description: "Check the outcome of your conference payment.",
});

export default async function PaymentResultPage({
  params,
}: {
  params: Promise<{ paymentId: string }>;
}) {
  const { paymentId } = await params;
  const result = await paymentService.findPaymentResult(paymentId);
  if (!result) notFound();

  const { payment, registrants } = result;
  const amount = formatCurrency(payment.amountMinor / 100, payment.currency);
  const singleRegistrant =
    registrants.length === 1 ? registrants[0] : null;
  const backHref = singleRegistrant?.registrationCode
    ? `/registration/${singleRegistrant.registrationCode}`
    : registrants[0]?.assemblyId
      ? `/payment?assembly=${registrants[0].assemblyId}`
      : "/payment";
  const successful = payment.status === "SUCCESSFUL";
  const failed = payment.status === "FAILED";

  return (
    <main className="min-h-screen">
      <div className="page-shell py-10">
        <div className="mx-auto max-w-xl">
          <div className="rounded-2xl border-hairline border-primary-100 bg-white p-8 text-center shadow-xl shadow-zinc-100 sm:p-10">
            <span
              className={`mx-auto grid size-16 place-items-center rounded-full ${
                successful
                  ? "bg-emerald-50 text-emerald-700"
                  : failed
                    ? "bg-rose-50 text-rose-700"
                    : "bg-amber-50 text-amber-700"
              }`}
            >
              {successful ? (
                <CheckCircle2 size={32} strokeWidth={1.75} />
              ) : failed ? (
                <XCircle size={32} strokeWidth={1.75} />
              ) : (
                <Clock3 size={32} strokeWidth={1.75} />
              )}
            </span>

            <p className="eyebrow mt-6">Payment</p>
            <h1 className="mt-3 font-display text-3xl uppercase leading-none sm:text-4xl">
              {successful
                ? "Payment confirmed"
                : failed
                  ? "Payment not completed"
                  : "Payment pending"}
            </h1>
            <p className="mx-auto mt-4 max-w-md text-sm leading-6 text-slate-600">
              {successful
                ? "Your payment has been verified and the selected registrations are confirmed."
                : failed
                  ? "This payment attempt did not complete. You can start another attempt from your registration or the payment page."
                  : "We have not received a final confirmation yet. Check again in a moment if you have completed the payment."}
            </p>

            <div className="mx-auto mt-7 max-w-sm rounded-xl border border-dashed border-primary-200 bg-primary-50/70 px-5 py-4">
              <p className="text-[10px] font-bold uppercase tracking-[.2em] text-primary-600">
                Amount
              </p>
              <p className="mt-1 text-2xl font-semibold text-slate-900">
                {amount}
              </p>
              {payment.providerReference && (
                <p className="mt-2 break-all font-mono text-[10px] text-slate-500">
                  {payment.providerReference}
                </p>
              )}
            </div>

            {registrants.length > 0 && (
              <div className="mt-6 text-left">
                <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.18em] text-slate-400">
                  <ReceiptText size={14} /> Registrants
                </p>
                <ul className="mt-2 divide-y divide-slate-100 text-sm">
                  {registrants.map((registrant) => (
                    <li
                      key={registrant.id}
                      className="flex items-center justify-between gap-3 py-2.5"
                    >
                      <span className="font-medium text-slate-800">
                        {registrant.fullName}
                      </span>
                      <span className="text-xs text-slate-500">
                        {registrant.status === "CONFIRMED"
                          ? "Confirmed"
                          : "Awaiting payment"}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="mt-7 space-y-3">
              {successful && singleRegistrant?.registrationCode && (
                <Link
                  href={`/registration/${singleRegistrant.registrationCode}`}
                  className={`${buttonVariants({ variant: "secondary", size: "lg" })} w-full`}
                >
                  View registration and ticket
                </Link>
              )}
              {!successful && !failed && (
                <PaymentStatusActions paymentId={payment.id} />
              )}
              {!successful && (
                <a
                  href={backHref}
                  className={`${buttonVariants({ variant: "outline", size: "lg" })} w-full`}
                >
                  {failed ? "Try another payment" : "Return to payment"}
                </a>
              )}
              {successful && registrants.length > 1 && (
                <a
                  href={backHref}
                  className={`${buttonVariants({ variant: "outline", size: "lg" })} w-full`}
                >
                  Return to payment page
                </a>
              )}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
