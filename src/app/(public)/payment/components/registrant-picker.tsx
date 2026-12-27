"use client";

import {
  LoaderCircle,
  ReceiptText,
  Search,
  SearchX,
  UsersRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type {
  BulkPaymentMember,
  BulkPaymentRates,
} from "@/features/payment/service";
import { formatCurrency } from "@/lib/utils";

type MembersStatus = "idle" | "loading" | "ready" | "error";

function memberAmount(categorySlug: string | null, rates: BulkPaymentRates) {
  return categorySlug === "student" ? rates.student : rates.nonStudent;
}

type Props = {
  status: MembersStatus;
  members: BulkPaymentMember[];
  visibleMembers: BulkPaymentMember[];
  selectedMemberIds: Set<string>;
  selectedCount: number;
  searchQuery: string;
  error: string | null;
  allVisibleSelected: boolean;
  disabled: boolean;
  rates: BulkPaymentRates;
  onSearchQueryChange: (value: string) => void;
  onToggleMember: (memberId: string, checked: boolean) => void;
  onToggleVisible: () => void;
  onClearSelection: () => void;
  onRetry: () => void;
};

export function RegistrantPicker({
  status,
  members,
  visibleMembers,
  selectedMemberIds,
  selectedCount,
  searchQuery,
  error,
  allVisibleSelected,
  disabled,
  rates,
  onSearchQueryChange,
  onToggleMember,
  onToggleVisible,
  onClearSelection,
  onRetry,
}: Props) {
  const normalizedQuery = searchQuery.trim();
  const isLoading = status === "idle" || status === "loading";

  return (
    <div className="mt-7">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-secondary-700">
          <ReceiptText size={18} strokeWidth={1.8} />
          <h2 className="text-sm font-semibold text-slate-900">Registrants</h2>
        </div>
        {status === "ready" && members.length > 0 && (
          <span className="text-xs text-slate-500">{selectedCount} selected</span>
        )}
      </div>

      {isLoading && (
        <div className="mt-4 flex items-center justify-center gap-2 rounded-xl border border-slate-100 py-10 text-sm text-slate-500">
          <LoaderCircle className="size-4 animate-spin" />
          Loading registrants…
        </div>
      )}

      {status === "error" && (
        <div className="mt-4 rounded-xl border border-rose-100 bg-rose-50 px-5 py-8 text-center">
          <p className="text-sm text-rose-700">
            {error ?? "Could not load registrants."}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-4 normal-case tracking-normal"
            onClick={onRetry}
          >
            Try again
          </Button>
        </div>
      )}

      {status === "ready" && members.length === 0 && (
        <div className="mt-4 rounded-xl border border-dashed border-primary-100 bg-primary-50/40 px-6 py-10 text-center">
          <UsersRound
            className="mx-auto text-primary-300"
            size={26}
            strokeWidth={1.5}
          />
          <p className="mt-3 text-sm font-semibold text-slate-700">
            No active registrants
          </p>
          <p className="mt-1 text-xs text-slate-500">
            There are no pending or confirmed registrations under this
            assembly.
          </p>
        </div>
      )}

      {status === "ready" && members.length > 0 && (
        <>
          <div className="mt-4 flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={searchQuery}
                onChange={(event) =>
                  onSearchQueryChange(event.currentTarget.value)
                }
                placeholder="Search registrants by name..."
                aria-label="Search registrants by name"
                disabled={disabled}
                className="h-10 pl-9"
              />
            </div>
            <Button
              type="button"
              variant="outline"
              className="h-10 shrink-0 px-3 normal-case tracking-normal"
              disabled={disabled || !visibleMembers.length}
              onClick={onToggleVisible}
            >
              {allVisibleSelected
                ? normalizedQuery
                  ? "Deselect matches"
                  : "Deselect all"
                : normalizedQuery
                  ? "Select matches"
                  : "Select all"}
            </Button>
          </div>

          <div className="mt-2 flex items-center justify-between gap-3 text-[11px] text-slate-500">
            <span aria-live="polite">
              {normalizedQuery
                ? `${visibleMembers.length} of ${members.length} registrant${
                    members.length === 1 ? "" : "s"
                  }`
                : `${members.length} registrant${
                    members.length === 1 ? "" : "s"
                  }`}
            </span>
            {selectedCount > 0 && (
              <button
                type="button"
                disabled={disabled}
                onClick={onClearSelection}
                className="font-semibold text-primary hover:underline disabled:pointer-events-none disabled:opacity-50"
              >
                Clear selection
              </button>
            )}
          </div>

          {visibleMembers.length ? (
            <ul className="mt-3 max-h-[26rem] divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-100">
              {visibleMembers.map((member) => (
                <li key={member.id}>
                  <label
                    className={`flex items-start gap-3 px-4 py-3 transition hover:bg-slate-50 ${
                      disabled ? "cursor-default" : "cursor-pointer"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={selectedMemberIds.has(member.id)}
                      disabled={disabled}
                      onChange={(event) =>
                        onToggleMember(member.id, event.target.checked)
                      }
                      className="mt-0.5 size-4 shrink-0 cursor-pointer accent-primary disabled:cursor-not-allowed"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-slate-800">
                        {member.fullName}
                      </span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500">
                        <span>{member.categoryName ?? "Registrant"}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {formatCurrency(
                            memberAmount(member.categorySlug, rates),
                            rates.currency,
                          )}
                        </span>
                        {member.status === "CONFIRMED" ? (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                            Confirmed
                          </span>
                        ) : (
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                            Pending payment
                          </span>
                        )}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          ) : (
            <div className="mt-3 rounded-xl border border-dashed border-primary-100 bg-primary-50/40 px-6 py-10 text-center">
              <SearchX
                className="mx-auto text-primary-300"
                size={26}
                strokeWidth={1.5}
              />
              <p className="mt-3 text-sm font-semibold text-slate-700">
                No registrants match &quot;{normalizedQuery}&quot;
              </p>
              <Button
                type="button"
                variant="link"
                size="sm"
                className="mt-2 px-0 normal-case tracking-normal"
                onClick={() => onSearchQueryChange("")}
              >
                Clear search
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
