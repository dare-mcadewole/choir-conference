"use client";

import { useEffect, useMemo, useState } from "react";
import { Building2, Wallet } from "lucide-react";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { Input } from "@/components/ui/input";
import {
  getBulkPaymentMembers,
  startBulkPaymentCheckout,
} from "@/features/payment/actions";
import type {
  AssemblyBulkPaymentSummary,
  BulkPaymentMember,
  BulkPaymentRates,
} from "@/features/payment/service";
import { PaymentSummary } from "./payment-summary";
import { RegistrantPicker } from "./registrant-picker";

type MembersStatus = "idle" | "loading" | "ready" | "error";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function BulkPaymentForm({
  assemblies,
  rates,
  initialAssemblyId,
  minimumAttendees,
}: {
  assemblies: AssemblyBulkPaymentSummary[];
  rates: BulkPaymentRates;
  initialAssemblyId?: string;
  minimumAttendees: number;
}) {
  const [selectedId, setSelectedId] = useState(
    initialAssemblyId &&
      assemblies.some((assembly) => assembly.id === initialAssemblyId)
      ? initialAssemblyId
      : "",
  );
  const [members, setMembers] = useState<BulkPaymentMember[]>([]);
  const [membersStatus, setMembersStatus] = useState<MembersStatus>("idle");
  const [membersError, setMembersError] = useState<string | null>(null);
  const [membersReloadKey, setMembersReloadKey] = useState(0);
  const [selectedMemberIds, setSelectedMemberIds] = useState<Set<string>>(
    new Set(),
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [email, setEmail] = useState("");
  const selected = assemblies.find((assembly) => assembly.id === selectedId);

  useEffect(() => {
    setMembers([]);
    setMembersError(null);
    if (!selectedId) {
      setMembersStatus("idle");
      return;
    }

    let cancelled = false;
    setMembersStatus("loading");
    getBulkPaymentMembers(selectedId)
      .then((result) => {
        if (cancelled) return;
        if (!result.ok) {
          setMembersStatus("error");
          setMembersError(result.error);
          return;
        }
        setMembers(result.members);
        setMembersStatus("ready");
      })
      .catch(() => {
        if (cancelled) return;
        setMembersStatus("error");
        setMembersError(
          "Could not load registrants for this assembly. Please try again.",
        );
      });

    return () => {
      cancelled = true;
    };
  }, [selectedId, membersReloadKey]);

  useEffect(() => {
    setSelectedMemberIds(new Set());
    setSearchQuery("");
  }, [selectedId]);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const visibleMembers = useMemo(
    () =>
      normalizedQuery
        ? members.filter((member) =>
            member.fullName.toLowerCase().includes(normalizedQuery),
          )
        : members,
    [members, normalizedQuery],
  );
  const selectedMembers = useMemo(
    () => members.filter((member) => selectedMemberIds.has(member.id)),
    [members, selectedMemberIds],
  );
  const selectedCount = selectedMembers.length;
  const selectedStudentCount = selectedMembers.filter(
    (member) => member.categorySlug === "student",
  ).length;
  const selectedNonStudentCount = selectedCount - selectedStudentCount;
  const selectedStudentAmount = selectedStudentCount * rates.student;
  const selectedNonStudentAmount = selectedNonStudentCount * rates.nonStudent;
  const amountDue = selectedStudentAmount + selectedNonStudentAmount;
  const allVisibleSelected =
    visibleMembers.length > 0 &&
    visibleMembers.every((member) => selectedMemberIds.has(member.id));

  const [isStartingPayment, setIsStartingPayment] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const isPaymentLocked = isStartingPayment;

  async function startPayment() {
    if (isStartingPayment) return;
    if (!selectedId || !selectedMembers.length) return;
    if (selectedMembers.length < minimumAttendees) {
      setPaymentError(
        `Select at least ${minimumAttendees} registrant${minimumAttendees === 1 ? "" : "s"} for a bulk payment.`,
      );
      return;
    }
    if (!EMAIL_PATTERN.test(email.trim())) {
      setPaymentError("Enter a valid email address for your receipt.");
      return;
    }

    setPaymentError(null);
    setIsStartingPayment(true);
    try {
      const response = await startBulkPaymentCheckout({
        assemblyId: selectedId,
        registrationIds: selectedMembers.map((member) => member.id),
        email: email.trim(),
      });
      if (!response.ok) {
        setPaymentError(response.error);
        setIsStartingPayment(false);
        return;
      }
      if (response.result.kind === "redirect") {
        window.location.assign(response.result.authorizationUrl);
        return;
      }
      window.location.assign(`/payment/result/${response.result.paymentId}`);
    } catch {
      setPaymentError("Payment could not be started. Please try again.");
      setIsStartingPayment(false);
    }
  }

  function clearPaymentFeedback() {
    setPaymentError(null);
  }

  function handleAssemblyChange(
    assembly: AssemblyBulkPaymentSummary | null,
  ) {
    if (isPaymentLocked) return;
    const nextId = assembly?.id ?? "";
    if (nextId === selectedId) return;
    clearPaymentFeedback();
    setSelectedId(nextId);
    setSelectedMemberIds(new Set());
    setSearchQuery("");
    setMembers([]);
    setMembersError(null);
    setMembersStatus(nextId ? "loading" : "idle");
  }

  function handleEmailChange(value: string) {
    setEmail(value);
    clearPaymentFeedback();
  }

  function toggleMember(memberId: string, checked: boolean) {
    if (isPaymentLocked) return;
    clearPaymentFeedback();
    setSelectedMemberIds((current) => {
      const next = new Set(current);
      if (checked) next.add(memberId);
      else next.delete(memberId);
      return next;
    });
  }

  function toggleVisibleMembers() {
    if (isPaymentLocked) return;
    clearPaymentFeedback();
    setSelectedMemberIds((current) => {
      const next = new Set(current);
      if (allVisibleSelected) {
        for (const member of visibleMembers) next.delete(member.id);
      } else {
        for (const member of visibleMembers) next.add(member.id);
      }
      return next;
    });
  }

  function clearSelection() {
    if (isPaymentLocked) return;
    clearPaymentFeedback();
    setSelectedMemberIds(new Set());
  }

  if (!assemblies.length) {
    return (
      <section className="rounded-2xl border-hairline border-primary-100 bg-white p-8 text-center shadow-xl shadow-zinc-100 sm:p-10">
        <span className="mx-auto grid size-14 place-items-center rounded-full bg-primary-50 text-primary">
          <Wallet size={26} strokeWidth={1.75} />
        </span>
        <h2 className="mt-5 font-display text-2xl uppercase text-slate-900">
          No registrations to settle yet
        </h2>
        <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-slate-600">
          Bulk payment will be available once assemblies have active
          registrations.
        </p>
      </section>
    );
  }

  const totalRegistrants =
    members.length || selected?.totalRegistrations || 0;

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <section className="rounded-2xl border-hairline border-primary-100 bg-white p-6 shadow-xl shadow-zinc-100 sm:p-8">
        <label
          htmlFor="bulk-payment-assembly"
          className="mb-1.5 block text-xs font-medium text-slate-700"
        >
          Assembly
        </label>
        <Combobox
          items={assemblies}
          value={selected ?? null}
          onValueChange={handleAssemblyChange}
          itemToStringLabel={(assembly) => assembly.name}
          itemToStringValue={(assembly) => assembly.id}
          autoHighlight
        >
          <ComboboxInput
            id="bulk-payment-assembly"
            aria-describedby="bulk-payment-assembly-hint"
            placeholder="Search assemblies..."
            showClear
            disabled={isPaymentLocked}
            className="w-full"
          />
          <ComboboxContent>
            <ComboboxEmpty>No assemblies found.</ComboboxEmpty>
            <ComboboxList>
              {(assembly: (typeof assemblies)[number]) => (
                <ComboboxItem key={assembly.id} value={assembly}>
                  <span className="truncate">{assembly.name}</span>
                  <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                    {assembly.totalRegistrations} registration
                    {assembly.totalRegistrations === 1 ? "" : "s"}
                  </span>
                </ComboboxItem>
              )}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
        <p
          id="bulk-payment-assembly-hint"
          className="mt-2 text-xs leading-5 text-slate-500"
        >
          Choose the assembly whose registrations you want to settle.
        </p>

        {selected ? (
          <>
            <div className="mt-5">
              <label
                htmlFor="bulk-payment-email"
                className="mb-1.5 block text-xs font-medium text-slate-700"
              >
                Receipt email
              </label>
              <Input
                id="bulk-payment-email"
                type="email"
                value={email}
                onChange={(event) =>
                  handleEmailChange(event.currentTarget.value)
                }
                placeholder="you@example.com"
                autoComplete="email"
                disabled={isPaymentLocked}
                className="h-10"
              />
              <p className="mt-2 text-xs leading-5 text-slate-500">
                The payment receipt is sent to this address.
              </p>
            </div>

            <RegistrantPicker
              status={membersStatus}
              members={members}
              visibleMembers={visibleMembers}
              selectedMemberIds={selectedMemberIds}
              selectedCount={selectedCount}
              searchQuery={searchQuery}
              error={membersError}
              allVisibleSelected={allVisibleSelected}
              disabled={isPaymentLocked}
              rates={rates}
              onSearchQueryChange={setSearchQuery}
              onToggleMember={toggleMember}
              onToggleVisible={toggleVisibleMembers}
              onClearSelection={clearSelection}
              onRetry={() => setMembersReloadKey((key) => key + 1)}
            />
          </>
        ) : (
          <div className="mt-7 rounded-xl border border-dashed border-primary-100 bg-primary-50/40 px-6 py-10 text-center">
            <Building2
              className="mx-auto text-primary-300"
              size={26}
              strokeWidth={1.5}
            />
            <p className="mt-3 text-sm font-semibold text-slate-700">
              Select an assembly to see its registrants
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Choose the members you want to pay for.
            </p>
          </div>
        )}
      </section>

      <PaymentSummary
        assemblyName={selected?.name ?? null}
        totalRegistrants={totalRegistrants}
        selectedCount={selectedCount}
        selectedStudentCount={selectedStudentCount}
        selectedNonStudentCount={selectedNonStudentCount}
        selectedStudentAmount={selectedStudentAmount}
        selectedNonStudentAmount={selectedNonStudentAmount}
        amountDue={amountDue}
        rates={rates}
        minimumAttendees={minimumAttendees}
        isStartingPayment={isStartingPayment}
        canPay={Boolean(email.trim())}
        paymentError={paymentError}
        onProceed={() => void startPayment()}
      />
    </div>
  );
}
