import Link from "next/link";
import { ArrowLeft, LockKeyhole } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import * as conferenceService from "@/features/conference/service";
import * as paymentService from "@/features/payment/service";
import { createMetadata } from "@/lib/seo";
import { BulkPaymentForm } from "./components/bulk-payment-form";

export const metadata = createMetadata({
  title: "Payment by Assembly",
  description:
    "Select registrants and calculate the conference payment due for an assembly.",
});

export default async function BulkPaymentPage({
  searchParams,
}: {
  searchParams: Promise<{ assembly?: string }>;
}) {
  const { assembly } = await searchParams;
  const settings = await conferenceService.findOne().catch(() => null);
  const paymentsAccepted = settings?.acceptPayments === true;

  if (!paymentsAccepted) {
    const unavailable = !settings;

    return (
      <main className="min-h-screen">
        <div className="page-shell py-8">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600"
          >
            <ArrowLeft size={16} /> Back to conference
          </Link>

          <div className="mx-auto mt-16 max-w-xl rounded-2xl border-hairline border-primary-100 bg-white p-8 text-center shadow-xl shadow-zinc-100 sm:p-10">
            <span className="mx-auto grid size-14 place-items-center rounded-full bg-secondary text-primary">
              <LockKeyhole size={26} strokeWidth={1.8} />
            </span>
            <p className="eyebrow mt-6">All Choirs&apos; Conference 2027</p>
            <h1 className="mt-3 font-display text-2xl uppercase leading-none sm:text-3xl">
              {unavailable
                ? "Payments are unavailable"
                : "Payments are not being accepted"}
            </h1>
            <p className="mx-auto mt-4 max-w-md text-sm leading-6 text-slate-600">
              {unavailable
                ? "We could not load payment details right now. Please try again shortly."
                : "Online payments are not being accepted right now. Please check back later or reach out to the conference team."}
            </p>
            <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
              <Link
                href="/"
                className={cn(
                  buttonVariants({ variant: "outline", size: "lg" }),
                  "w-full border-primary-100 text-primary-700 hover:bg-primary-50 sm:w-auto",
                )}
              >
                Return home
              </Link>
            </div>
          </div>
        </div>
      </main>
    );
  }

  let data;
  try {
    data = await paymentService.findBulkPaymentSummaries();
  } catch {
    data = {
      assemblies: [],
      rates: { student: 0, nonStudent: 0, currency: "NGN" },
    };
  }

  return (
    <main className="min-h-screen">
      <div className="page-shell py-8">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600"
        >
          <ArrowLeft size={16} /> Back to conference
        </Link>

        <div className="mx-auto mt-12 max-w-5xl">
          <p className="eyebrow">All Choirs&apos; Conference 2027</p>
          <h1 className="mt-4 font-display text-3xl uppercase md:text-5xl">
            Payment by Assembly
          </h1>
          <p className="mt-4 max-w-2xl text-slate-600">
            Select an assembly, then choose the registrants you want to pay for.
            The expected amount updates based on your selection.
          </p>

          <div className="mt-10">
            <BulkPaymentForm
              assemblies={data.assemblies}
              rates={data.rates}
              initialAssemblyId={assembly}
              minimumAttendees={settings?.minBulkPaymentAttendees ?? 1}
            />
          </div>
        </div>
      </div>
    </main>
  );
}
