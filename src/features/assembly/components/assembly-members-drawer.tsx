"use client";

import * as React from "react";
import useSWR from "swr";
import { LoaderCircle, UsersRound, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { cn } from "@/lib/utils";
import type { AssemblyMembers } from "@/features/assembly/service";

async function fetchAssemblyMembers(url: string): Promise<AssemblyMembers> {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Unable to load assembly members.");
  return response.json();
}

export function AssemblyMembersDrawer({
  assemblyId,
  assemblyName,
  className,
}: {
  assemblyId: string;
  assemblyName?: string;
  className?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const { data, error, isLoading, mutate } = useSWR<AssemblyMembers>(
    open ? `/api/assemblies/${encodeURIComponent(assemblyId)}/members` : null,
    fetchAssemblyMembers,
  );
  const members = data?.members ?? [];
  const name = assemblyName ?? data?.assembly.name;

  return (
    <Drawer open={open} onOpenChange={setOpen} swipeDirection="right">
      <DrawerTrigger
        render={
          <Button variant="link" size="sm" className={cn("px-0", className)} />
        }
      >
        View members
      </DrawerTrigger>
      <DrawerContent className="min-w-full md:min-w-[560px]">
        <DrawerHeader className="flex-row items-start justify-between gap-4 pb-4 pt-10">
          <div className="min-w-0">
            <DrawerTitle className="font-semibold text-xl uppercase text-slate-900">
              {name ?? "Assembly members"}
            </DrawerTitle>
            <DrawerDescription>
              {error
                ? "Unable to load members"
                : isLoading
                  ? "Loading members…"
                  : `${members.length} registered member${
                      members.length === 1 ? "" : "s"
                    }`}
            </DrawerDescription>
          </div>
          <DrawerClose className={"absolute right-3 top-3"}>
            <X strokeWidth={1.5} />
          </DrawerClose>
        </DrawerHeader>

        <div className="flex-1 overflow-y-auto border-t border-slate-100">
          {isLoading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
              <LoaderCircle className="size-4 animate-spin" />
              Loading members…
            </div>
          ) : error ? (
            <div className="px-4 py-12 text-center">
              <p className="text-sm text-slate-500">
                We couldn't load the members for this assembly.
              </p>
              <Button
                variant="outline"
                size="sm"
                className="mt-4"
                onClick={() => mutate()}
              >
                Try again
              </Button>
            </div>
          ) : !members.length ? (
            <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
              <UsersRound
                className="size-8 text-slate-300"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <p className="text-sm text-slate-500">
                No members have registered under this assembly yet.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 px-4">
              {members.map((member, index) => (
                <li key={member.id} className="flex items-center gap-3 py-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-slate-100 text-[11px] font-bold text-slate-600">
                    {index + 1}
                  </span>
                  <span className="min-w-0 truncate text-sm font-medium text-slate-700">
                    {member.fullName}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
