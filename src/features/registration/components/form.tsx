"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, Clock, CreditCard, LoaderCircle } from "lucide-react";
import { Controller, useForm } from "react-hook-form";
import type { z } from "zod";
import { openPaystackCheckout } from "@/features/payment/checkout";
import type { PaystackCheckoutConfig } from "@/features/payment/types";
import {
  checkRegistrationPayment,
  retryRegistrationPayment,
  submitRegistration,
} from "@/features/registration/actions";
import { formatCurrency } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
} from "@/components/ui/combobox";
import { Picker } from "@/components/ui/picker";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  createRegistrationFormSchema,
  registrationSchema,
  type RegistrationInput,
} from "@/features/registration/validation";
import { RegistrationErrorDialog } from "./error-dialog";
import { Field } from "./field";
import { Input } from "@/components/ui/input";
import { Gender, VOCAL_PART_OPTIONS, VocalPart } from "@/db/schema";
import { TicketCard } from "@/features/ticket/components/ticket-card";
import type {
  HistoricalJsonData,
  TicketDetails,
} from "@/features/ticket/types";

type Option = {
  id: string;
  name: string;
  slug?: string;
  type?: "SECONDARY" | "TERTIARY";
};
type Props = {
  assemblies: Array<{ id: string; name: string }>;
  categories: Option[];
  positions: Option[];
  institutions: string[];
  levels: Array<Option & { institutionType: "SECONDARY" | "TERTIARY" }>;
  initial?: {
    fullName?: string;
    email?: string;
    phone?: string;
    data?: HistoricalJsonData;
  };
};

const supportTemplate =
  "Hi support, please add my assembly to the choir conference registration site: ";

type SuccessState = {
  code: string | null;
  requiresPayment: boolean;
  ticket: TicketDetails | null;
};

type PendingPaymentState = {
  registrationId: string;
  ticketPrice: string;
  currency: string;
  reference: string | null;
  stage: "unpaid" | "confirming" | "delayed";
  message: string | null;
};

const PAYMENT_POLL_INTERVAL_MS = 1500;
const PAYMENT_POLL_ATTEMPTS = 40;

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function RegistrationForm({
  assemblies,
  categories,
  positions,
  institutions,
  levels,
  initial,
}: Props) {
  const [success, setSuccess] = useState<SuccessState | null>(null);
  const [pendingPayment, setPendingPayment] =
    useState<PendingPaymentState | null>(null);
  const [isStartingPayment, setIsStartingPayment] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const paymentAttemptRef = useRef(0);
  const paymentSettledRef = useRef(false);
  const supportContact = process.env.NEXT_PUBLIC_SUPPORT_CONTACT;

  const schema = useMemo(
    () => createRegistrationFormSchema(categories),
    [categories],
  );

  const historicalAssemblyId = useMemo(() => {
    const assembly = initial?.data?.assembly;
    if (!assembly) return "";

    const assemblyLocation = assembly.trim().split(" ").pop()?.toLowerCase();
    if (!assemblyLocation) return "";

    return (
      assemblies.find((a) => a.name.toLowerCase().includes(assemblyLocation))
        ?.id ?? ""
    );
  }, [assemblies, initial?.data]);

  const historicalChoirPositionId = useMemo(() => {
    const position = initial?.data?.choir_position?.toLowerCase();
    if (!position || position === "choir member") return "";

    const key = ["choirmaster", "choirmistress"].includes(position)
      ? "choir master"
      : position;

    return positions.find((p) => p.name.toLowerCase().includes(key))?.id ?? "";
  }, [positions, initial?.data]);

  const historicalCategoryId = useMemo(() => {
    const category = initial?.data?.category?.toLowerCase();
    if (!category) return "";

    let key = category;
    if (["secondary school student", "undergraduate"].includes(category)) {
      key = "student";
    } else if (category === "worker") {
      key = "employed";
    }

    return categories.find((c) => c.name.toLowerCase().includes(key))?.id ?? "";
  }, [categories, initial?.data]);

  const {
    control,
    handleSubmit,
    register,
    resetField,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<z.input<typeof registrationSchema>, unknown, RegistrationInput>({
    resolver: zodResolver(schema),
    defaultValues: {
      fullName: initial?.fullName ?? "",
      email: initial?.email ?? "",
      phone: initial?.phone?.replace(/\D/g, "") ?? "",
      institution: initial?.data?.institution ?? "",
      gender: (initial?.data?.gender?.toUpperCase() ?? "") as Gender,
      ageRange: initial?.data?.ageRange || initial?.data?.age,
      assemblyId: historicalAssemblyId,
      part: (initial?.data?.part?.toUpperCase() ?? "") as VocalPart,
      positionIds: historicalChoirPositionId ? [historicalChoirPositionId] : [],
      categoryId: historicalCategoryId,
    },
    shouldUnregister: true,
  });

  const phoneField = register("phone");
  const categoryId = watch("categoryId");
  const institution = watch("institution");
  const category = categories.find((item) => item.id === categoryId);
  const isStudent = category?.slug === "student";

  const filteredInstitutions = useMemo(() => {
    const search = institution?.toLowerCase() ?? "";
    return institutions
      .filter((i) => i.toLowerCase().indexOf(search) !== -1)
      .slice(0, 8);
  }, [institutions, institution]);

  useEffect(() => {
    return () => {
      paymentAttemptRef.current += 1;
    };
  }, []);

  async function confirmPayment(
    attempt: number,
    reference: string,
    registrationId: string,
    ticketPrice: string,
    currency: string,
  ) {
    for (let index = 0; index < PAYMENT_POLL_ATTEMPTS; index += 1) {
      if (attempt !== paymentAttemptRef.current) return;
      try {
        const response = await checkRegistrationPayment(reference);
        if (attempt !== paymentAttemptRef.current) return;
        if (!response.ok) {
          setPendingPayment((current) =>
            current && current.registrationId === registrationId
              ? {
                  ...current,
                  stage: current.reference ? "delayed" : "unpaid",
                  message: response.error,
                }
              : current,
          );
          return;
        }
        if (response.status === "SUCCESSFUL" && response.ticket) {
          setPendingPayment(null);
          setSuccess({
            code: response.ticket.code,
            requiresPayment: false,
            ticket: response.ticket,
          });
          return;
        }
        if (response.status === "FAILED") {
          setPendingPayment((current) =>
            current && current.registrationId === registrationId
              ? {
                  ...current,
                  reference: null,
                  stage: "unpaid",
                  message: "Your payment failed. Please try again.",
                }
              : current,
          );
          return;
        }
      } catch {
        if (attempt !== paymentAttemptRef.current) return;
        setPendingPayment((current) =>
          current && current.registrationId === registrationId
            ? {
                ...current,
                reference,
                stage: "delayed",
                message:
                  "We could not check your payment status. Please try again.",
              }
            : current,
        );
        return;
      }
      await wait(PAYMENT_POLL_INTERVAL_MS);
    }
    if (attempt !== paymentAttemptRef.current) return;
    setPendingPayment((current) =>
      current && current.registrationId === registrationId
        ? {
            ...current,
            reference,
            stage: "delayed",
            message:
              "We haven’t received confirmation from Paystack yet. If you completed payment, check again in a moment.",
          }
        : current,
    );
  }

  async function startCheckout(
    attempt: number,
    checkout: PaystackCheckoutConfig,
    registrationId: string,
    ticketPrice: string,
    currency: string,
  ) {
    paymentSettledRef.current = false;
    setIsStartingPayment(true);
    setPendingPayment({
      registrationId,
      ticketPrice,
      currency,
      reference: null,
      stage: "unpaid",
      message: null,
    });
    try {
      await openPaystackCheckout(checkout, {
        shouldOpen: () => attempt === paymentAttemptRef.current,
        onLoad: () => {
          if (attempt !== paymentAttemptRef.current) return;
          setIsStartingPayment(false);
        },
        onSuccess: (reference) => {
          if (attempt !== paymentAttemptRef.current) return;
          paymentSettledRef.current = true;
          setIsStartingPayment(false);
          setPendingPayment((current) =>
            current
              ? {
                  ...current,
                  reference,
                  stage: "confirming",
                  message: null,
                }
              : current,
          );
          void confirmPayment(
            attempt,
            reference,
            registrationId,
            ticketPrice,
            currency,
          );
        },
        onCancel: () => {
          if (attempt !== paymentAttemptRef.current) return;
          if (paymentSettledRef.current) return;
          setIsStartingPayment(false);
          setPendingPayment((current) =>
            current
              ? {
                  ...current,
                  stage: "unpaid",
                  message:
                    "Payment was not completed. You can try again whenever you are ready.",
                }
              : current,
          );
        },
        onError: (message) => {
          if (attempt !== paymentAttemptRef.current) return;
          setIsStartingPayment(false);
          setPendingPayment((current) =>
            current ? { ...current, stage: "unpaid", message } : current,
          );
        },
      });
    } catch (checkoutError) {
      if (attempt !== paymentAttemptRef.current) return;
      setIsStartingPayment(false);
      setPendingPayment((current) =>
        current
          ? {
              ...current,
              stage: "unpaid",
              message:
                checkoutError instanceof Error
                  ? checkoutError.message
                  : "Could not open secure checkout.",
            }
          : current,
      );
    }
  }

  async function handleRetryPayment() {
    if (!pendingPayment || isStartingPayment) return;
    if (pendingPayment.stage === "delayed" && pendingPayment.reference) {
      const { reference, registrationId, ticketPrice, currency } =
        pendingPayment;
      setPendingPayment((current) =>
        current ? { ...current, stage: "confirming", message: null } : current,
      );
      await confirmPayment(
        paymentAttemptRef.current,
        reference,
        registrationId,
        ticketPrice,
        currency,
      );
      return;
    }
    setIsStartingPayment(true);
    try {
      const response = await retryRegistrationPayment(
        pendingPayment.registrationId,
      );
      if (!response.ok) {
        setIsStartingPayment(false);
        setPendingPayment((current) =>
          current ? { ...current, message: response.error } : current,
        );
        return;
      }
      const attempt = paymentAttemptRef.current + 1;
      paymentAttemptRef.current = attempt;
      await startCheckout(
        attempt,
        response.checkout,
        response.registrationId,
        String(response.ticketPrice),
        response.currency,
      );
    } catch (retryError) {
      setIsStartingPayment(false);
      setPendingPayment((current) =>
        current
          ? {
              ...current,
              message:
                retryError instanceof Error
                  ? retryError.message
                  : "Payment could not be started.",
            }
          : current,
      );
    }
  }

  const onSubmit = handleSubmit(async (data) => {
    setError(null);
    const response = await submitRegistration(data);
    if (!response.ok) {
      setError(response.error);
      return;
    }
    if (response.requiresPayment && response.checkout) {
      const attempt = paymentAttemptRef.current + 1;
      paymentAttemptRef.current = attempt;
      void startCheckout(
        attempt,
        response.checkout,
        response.registrationId,
        String(response.ticketPrice),
        response.currency,
      );
      return;
    }
    setSuccess({
      code: response.code,
      requiresPayment: response.requiresPayment,
      ticket: response.ticket,
    });
  });

  if (!assemblies.length)
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-900">
        <strong>Registration setup is in progress.</strong>
        <p className="mt-2 text-sm">
          No active assemblies are currently assigned to a family for this
          conference. Please check back shortly.
        </p>
      </div>
    );

  if (success) {
    return (
      <div className="space-y-4">
        <div className="text-center">
          <CheckCircle2
            className="mx-auto text-secondary-600"
            size={80}
            strokeWidth={0.75}
          />
          <h2 className="mt-4 font-display text-3xl">
            You&apos;re Registered!
          </h2>
          <p className="mt-0.5 text-slate-600">
            {success.requiresPayment
              ? "Your registration is awaiting payment confirmation."
              : "Your digital ticket is ready"}
          </p>
        </div>
        {success.ticket && <TicketCard ticket={success.ticket} />}
      </div>
    );
  }

  if (pendingPayment) {
    const formattedAmount = formatCurrency(
      pendingPayment.ticketPrice,
      pendingPayment.currency,
    );
    return (
      <div className="space-y-6 text-center">
        {pendingPayment.stage === "confirming" ? (
          <>
            <span className="mx-auto grid size-16 place-items-center rounded-full bg-primary-50 text-primary">
              <LoaderCircle
                className="animate-spin"
                size={30}
                strokeWidth={1.75}
              />
            </span>
            <div>
              <h2 className="font-display text-3xl uppercase">
                Confirming payment
              </h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                We&apos;re waiting for Paystack to confirm your payment of{" "}
                <strong>{formattedAmount}</strong>. This usually takes a few
                seconds.
              </p>
            </div>
          </>
        ) : (
          <>
            <span className="mx-auto grid size-16 place-items-center rounded-full bg-primary-50 text-primary">
              {pendingPayment.stage === "delayed" ? (
                <Clock size={30} strokeWidth={1.75} />
              ) : (
                <CreditCard size={30} strokeWidth={1.75} />
              )}
            </span>
            <div>
              <h2 className="font-display text-3xl uppercase">
                {pendingPayment.stage === "delayed"
                  ? "Payment pending confirmation"
                  : "Complete your payment"}
              </h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                {pendingPayment.message ??
                  "Your registration has been saved. Complete payment to confirm your spot."}
              </p>
            </div>
            <div className="mx-auto max-w-sm rounded-xl border border-dashed border-primary-200 bg-primary-50/70 px-5 py-4">
              <p className="text-[10px] font-bold uppercase tracking-[.2em] text-primary-600">
                Amount due
              </p>
              <p className="mt-1 text-2xl font-semibold text-slate-900">
                {formattedAmount}
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="lg"
              className="w-full"
              loading={isStartingPayment}
              loadingText={
                pendingPayment.stage === "delayed"
                  ? "Checking payment..."
                  : "Opening checkout..."
              }
              onClick={() => void handleRetryPayment()}
            >
              {pendingPayment.stage === "delayed"
                ? "Check payment status"
                : "Pay now"}
            </Button>
            {supportContact && (
              <p className="text-xs leading-5 text-slate-500">
                Need help?{" "}
                <a
                  href={`https://wa.me/${supportContact}?text=${encodeURIComponent(
                    "Hi support, I need help with my conference registration payment.",
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-primary"
                >
                  Contact support
                </a>
                .
              </p>
            )}
          </>
        )}
      </div>
    );
  }

  return (
    <>
      <form onSubmit={onSubmit} noValidate className="space-y-7">
        <div className="grid gap-5 md:grid-cols-2">
          <Field label="Full name" error={errors.fullName?.message}>
            <Input {...register("fullName")} required />
          </Field>

          <Field
            label="Email address"
            hint="We’ll send your registration confirmation to this address."
            error={errors.email?.message}
          >
            <Input {...register("email")} type="email" required />
          </Field>

          <Field label="Phone number" error={errors.phone?.message}>
            <Input
              {...phoneField}
              type="tel"
              inputMode="numeric"
              pattern="[0-9]*"
              onChange={(event) => {
                event.currentTarget.value = event.currentTarget.value.replace(
                  /\D/g,
                  "",
                );
                void phoneField.onChange(event);
              }}
              required
            />
          </Field>

          <Controller
            control={control}
            name="gender"
            render={({ field }) => (
              <Field label="Gender" error={errors.gender?.message}>
                <Picker
                  list={["MALE", "FEMALE"]}
                  value={field.value ?? null}
                  onValueChange={(value) => field.onChange(value ?? "")}
                  onBlur={field.onBlur}
                  inputRef={field.ref}
                  name={field.name}
                  required
                  placeholder="Select gender"
                />
              </Field>
            )}
          />

          <Controller
            control={control}
            name="ageRange"
            render={({ field }) => (
              <Field label="Age Range" error={errors.ageRange?.message}>
                <Picker
                  list={[
                    "15 - 20",
                    "21 - 29",
                    "30 - 39",
                    "40 - 49",
                    "50 and above",
                  ]}
                  value={field.value ?? null}
                  onValueChange={(value) => field.onChange(value ?? "")}
                  onBlur={field.onBlur}
                  inputRef={field.ref}
                  name={field.name}
                  required
                  placeholder="Select age range"
                />
              </Field>
            )}
          />

          <Controller
            control={control}
            name="part"
            render={({ field }) => (
              <Field label="Part" error={errors.part?.message}>
                <Picker
                  list={VOCAL_PART_OPTIONS}
                  value={field.value ?? null}
                  onValueChange={(value) => field.onChange(value ?? "")}
                  onBlur={field.onBlur}
                  inputRef={field.ref}
                  name={field.name}
                  required
                  placeholder="Select your part"
                />
              </Field>
            )}
          />

          <Controller
            control={control}
            name="assemblyId"
            render={({ field }) => (
              <Combobox
                items={assemblies}
                value={
                  assemblies.find((assembly) => assembly.id === field.value) ??
                  null
                }
                onValueChange={(assembly) => field.onChange(assembly?.id ?? "")}
                itemToStringLabel={(assembly) => assembly.name}
                itemToStringValue={(assembly) => assembly.id}
                inputRef={field.ref}
                name={field.name}
                required
                autoHighlight
              >
                <Field
                  id="assembly-picker"
                  label="Assembly"
                  hint={
                    supportContact && (
                      <span>
                        <a
                          href={`https://wa.me/${supportContact}?text=${supportTemplate}`}
                          target="_blank"
                          className="font-semibold text-primary"
                        >
                          Reach out
                        </a>{" "}
                        if you can't find your assembly.
                      </span>
                    )
                  }
                  error={errors.assemblyId?.message}
                >
                  <ComboboxInput
                    placeholder="Search assemblies..."
                    onBlur={field.onBlur}
                    showClear
                    className="w-full"
                  />
                </Field>
                <ComboboxContent>
                  <ComboboxEmpty>No assemblies found.</ComboboxEmpty>
                  <ComboboxList>
                    {(assembly: (typeof assemblies)[number]) => (
                      <ComboboxItem key={assembly.id} value={assembly}>
                        {assembly.name}
                      </ComboboxItem>
                    )}
                  </ComboboxList>
                </ComboboxContent>
              </Combobox>
            )}
          />

          <Controller
            control={control}
            name="categoryId"
            render={({ field }) => (
              <Field label="Category" error={errors.categoryId?.message}>
                <Picker
                  list={categories.map(({ id, name }) => ({
                    label: name,
                    value: id,
                  }))}
                  value={field.value || null}
                  onValueChange={(value) => {
                    field.onChange(value ?? "");
                    resetField("institution");
                    resetField("academicLevelId");
                  }}
                  onBlur={field.onBlur}
                  inputRef={field.ref}
                  name={field.name}
                  required
                  placeholder="Select category"
                />
              </Field>
            )}
          />

          {isStudent && (
            <div className="col-span-full rounded-2xl bg-gold/10 p-5">
              <p className="text-sm font-bold text-ink">Student details</p>
              <div className="mt-4 grid gap-5 md:grid-cols-2">
                <Controller
                  control={control}
                  name="institution"
                  render={({ field }) => (
                    <Field
                      label="Institution"
                      hint="Enter the institution where you currently study"
                      error={errors.institution?.message}
                    >
                      <Input
                        {...register("institution")}
                        value={field.value}
                        onChange={field.onChange}
                        onBlur={field.onBlur}
                        list="institutions"
                        required
                      />
                      <datalist id="institutions">
                        {filteredInstitutions.map((institution, ix) => (
                          <option key={institution + ix} value={institution} />
                        ))}
                      </datalist>
                    </Field>
                  )}
                />
                <Controller
                  control={control}
                  name="academicLevelId"
                  render={({ field }) => (
                    <Field
                      label="Academic class / level"
                      error={errors.academicLevelId?.message}
                    >
                      <Picker
                        list={levels.map(({ id, name }) => ({
                          label: name,
                          value: id,
                        }))}
                        value={field.value ?? null}
                        onValueChange={(value) =>
                          field.onChange(value ?? undefined)
                        }
                        onBlur={field.onBlur}
                        inputRef={field.ref}
                        name={field.name}
                        required
                        disabled={!institution}
                        placeholder={
                          institution
                            ? "Select level"
                            : "Enter an institution first"
                        }
                      />
                    </Field>
                  )}
                />
              </div>
            </div>
          )}

          <Controller
            control={control}
            name="positionIds"
            render={({ field }) => {
              const selectedPositions = positions.filter((position) =>
                field.value?.includes(position.id),
              );

              return (
                <Field
                  label="Position held (Optional)"
                  hint="Select all the positions that apply to you."
                  error={errors.positionIds?.message}
                  group
                >
                  <Combobox
                    items={positions}
                    multiple
                    value={selectedPositions}
                    onValueChange={(selected) =>
                      field.onChange(selected.map((position) => position.id))
                    }
                    itemToStringLabel={(position) => position.name}
                    itemToStringValue={(position) => position.id}
                    inputRef={field.ref}
                    name={field.name}
                    autoHighlight
                    onOpenChange={(open, eventDetails) => {
                      if (!open && eventDetails.reason === "item-press") {
                        eventDetails.cancel();
                      }
                    }}
                  >
                    <ComboboxValue>
                      {(selected: (typeof positions)[number][]) => (
                        <ComboboxChips
                          className="w-full"
                          aria-invalid={Boolean(errors.positionIds)}
                        >
                          <>
                            {selected.map((position) => (
                              <ComboboxChip
                                key={position.id}
                                aria-label={position.name}
                              >
                                {position.name}
                              </ComboboxChip>
                            ))}
                            <ComboboxChipsInput
                              aria-label="Search positions"
                              onBlur={field.onBlur}
                              placeholder={
                                selected.length ? "" : "Search positions..."
                              }
                            />
                          </>
                        </ComboboxChips>
                      )}
                    </ComboboxValue>
                    <ComboboxContent>
                      <ComboboxEmpty>No positions found.</ComboboxEmpty>
                      <ComboboxList>
                        {(position: (typeof positions)[number]) => (
                          <ComboboxItem key={position.id} value={position}>
                            {position.name}
                          </ComboboxItem>
                        )}
                      </ComboboxList>
                    </ComboboxContent>
                  </Combobox>
                </Field>
              );
            }}
          />

          <Controller
            control={control}
            name="centralChoirMember"
            render={({ field }) => (
              <Field
                label="Are you a Central Choir member?"
                error={errors.centralChoirMember?.message}
                group
              >
                <RadioGroup
                  className="grid grid-cols-2 gap-1.5"
                  value={field.value ?? null}
                  onValueChange={field.onChange}
                  onBlur={field.onBlur}
                  inputRef={field.ref}
                  name={field.name}
                  required
                >
                  <label
                    className="
                    flex cursor-pointer items-center gap-2 rounded-md
                    border-[0.5px] px-3.5 py-2 h-10 text-sm font-medium
                  "
                  >
                    <RadioGroupItem value={true} />
                    Yes
                  </label>
                  <label
                    className="
                    flex cursor-pointer items-center gap-2 rounded-md
                    border-[0.5px] px-5 py-2 h-10 text-sm font-medium
                  "
                  >
                    <RadioGroupItem value={false} />
                    No
                  </label>
                </RadioGroup>
              </Field>
            )}
          />
        </div>

        <p className="text-xs leading-5 text-slate-500">
          By registering, you consent to the conference team processing your
          details for the purposes of this event.
        </p>

        <div className="flex justify-end">
          <Button
            type="submit"
            loading={isSubmitting}
            size="lg"
            variant="secondary"
            className="w-full md:w-auto"
            disabled={isSubmitting}
          >
            Register Now
          </Button>
        </div>
      </form>

      <RegistrationErrorDialog
        error={error}
        onClose={() => setError(null)}
        supportContact={supportContact}
      />
    </>
  );
}
