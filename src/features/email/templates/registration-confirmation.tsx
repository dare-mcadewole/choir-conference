import type { CSSProperties } from "react";
import {
  Button,
  Column,
  Heading,
  Link,
  Row,
  Section,
  Text,
} from "@react-email/components";
import type { PaymentStatus } from "@/features/payment/schema";
import { BaseEmail, emailColors } from "./base";

const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  PENDING: "Pending",
  SUCCESSFUL: "Paid",
  FAILED: "Failed",
};

const PAYMENT_STATUS_COLORS: Record<PaymentStatus, string> = {
  PENDING: "#B45309",
  SUCCESSFUL: "#047857",
  FAILED: "#BE123C",
};

export function RegistrationConfirmationEmail({
  kind = "registration",
  name,
  code,
  assembly,
  family,
  familyAlias,
  paymentStatus,
  amountLabel,
  paymentReference,
  ticketUrl,
  whatsappUrl,
}: {
  kind?: "registration" | "payment";
  name: string;
  code: string;
  assembly: string;
  family: string;
  familyAlias?: string | null;
  paymentStatus?: PaymentStatus | null;
  amountLabel?: string;
  paymentReference?: string | null;
  ticketUrl?: string | null;
  whatsappUrl?: string;
}) {
  const alias = familyAlias?.trim();
  const familyLabel = alias && alias !== family ? `${family} (${alias})` : family;
  const isPayment = kind === "payment";

  return (
    <BaseEmail
      preview={
        isPayment
          ? "Your All Choirs' Conference payment is confirmed"
          : "Your All Choirs' Conference registration is confirmed"
      }
    >
      <Text style={styles.eyebrow}>
        {isPayment ? "PAYMENT CONFIRMED" : "REGISTRATION CONFIRMED"}
      </Text>
      <Heading style={styles.heading}>
        {isPayment ? `Payment received, ${name}.` : `Welcome, ${name}.`}
      </Heading>
      <Text style={styles.paragraph}>
        {isPayment
          ? "We have received your payment for the All Choirs' Conference 2027. Your registration is now confirmed and your ticket is ready."
          : "Your registration for the All Choirs' Conference 2027 has been confirmed. Your ticket is ready to download now. A separate email will confirm your payment once it is received."}
      </Text>

      <Section style={styles.codePanel}>
        <Text style={styles.codeLabel}>REGISTRATION CODE</Text>
        <Text style={styles.codeValue}>{code}</Text>
      </Section>

      <Section style={styles.details}>
        <Row>
          <Column style={styles.detailColumn}>
            <Text style={styles.detailLabel}>ASSEMBLY</Text>
            <Text style={styles.detailValue}>{assembly}</Text>
          </Column>
          <Column style={styles.detailColumn}>
            <Text style={styles.detailLabel}>MUSIC GAMES FAMILY</Text>
            <Text style={styles.detailValue}>{familyLabel}</Text>
          </Column>
        </Row>
        {isPayment && paymentStatus && (
          <Row>
            <Column style={styles.paymentColumn}>
              <Text style={styles.detailLabel}>PAYMENT STATUS</Text>
              <Text
                style={{
                  ...styles.detailValue,
                  color: PAYMENT_STATUS_COLORS[paymentStatus],
                }}
              >
                {PAYMENT_STATUS_LABELS[paymentStatus]}
              </Text>
            </Column>
          </Row>
        )}
      </Section>

      {isPayment && amountLabel && (
        <Text style={styles.paymentSummary}>
          Amount paid: <strong>{amountLabel}</strong>
          {paymentReference ? ` · Reference ${paymentReference}` : ""}
        </Text>
      )}

      {ticketUrl && (
        <Button href={ticketUrl} style={styles.button}>
          VIEW YOUR TICKET
        </Button>
      )}

      {whatsappUrl && (
        <Text style={styles.whatsapp}>
          <Link href={whatsappUrl} style={styles.link}>
            Join your family WhatsApp group
          </Link>
        </Text>
      )}

      <Text style={styles.note}>
        {isPayment
          ? "Present your ticket QR code at conference check-in."
          : "You can download your ticket now. We will email you once your payment is confirmed."}
      </Text>
    </BaseEmail>
  );
}

const styles = {
  eyebrow: {
    color: emailColors.primary,
    fontSize: "10px",
    fontWeight: 700,
    letterSpacing: "2.4px",
    lineHeight: "14px",
    margin: "0 0 8px",
  },
  heading: {
    color: emailColors.ink,
    fontSize: "28px",
    fontWeight: 700,
    letterSpacing: "-0.4px",
    lineHeight: "34px",
    margin: "0 0 14px",
  },
  paragraph: {
    color: emailColors.body,
    fontSize: "14px",
    lineHeight: "22px",
    margin: "0 0 22px",
  },
  codePanel: {
    backgroundColor: emailColors.tint,
    border: `1px solid ${emailColors.border}`,
    borderLeft: `3px solid ${emailColors.accent}`,
    borderRadius: "12px",
    margin: "0 0 22px",
    padding: "16px 18px",
  },
  codeLabel: {
    color: emailColors.primary,
    fontSize: "9px",
    fontWeight: 700,
    letterSpacing: "2px",
    lineHeight: "14px",
    margin: 0,
  },
  codeValue: {
    color: emailColors.ink,
    fontSize: "24px",
    fontWeight: 700,
    letterSpacing: "1px",
    lineHeight: "30px",
    margin: "4px 0 0",
  },
  details: {
    borderBottom: `1px solid ${emailColors.border}`,
    borderTop: `1px solid ${emailColors.border}`,
    margin: "0 0 26px",
    padding: "14px 0",
  },
  detailColumn: {
    paddingRight: "12px",
    verticalAlign: "top",
    width: "50%",
  },
  paymentColumn: {
    paddingRight: "12px",
    paddingTop: "12px",
    verticalAlign: "top",
    width: "50%",
  },
  detailLabel: {
    color: emailColors.muted,
    fontSize: "9px",
    fontWeight: 600,
    letterSpacing: "1.6px",
    lineHeight: "14px",
    margin: 0,
  },
  detailValue: {
    color: emailColors.ink,
    fontSize: "14px",
    fontWeight: 600,
    lineHeight: "20px",
    margin: "3px 0 0",
  },
  paymentSummary: {
    color: emailColors.body,
    fontSize: "13px",
    lineHeight: "20px",
    margin: "0 0 20px",
  },
  button: {
    backgroundColor: emailColors.accent,
    borderRadius: "10px",
    color: emailColors.primary,
    display: "inline-block",
    fontSize: "12px",
    fontWeight: 700,
    letterSpacing: "1.2px",
    lineHeight: "16px",
    padding: "14px 22px",
    textDecoration: "none",
  },
  whatsapp: {
    fontSize: "13px",
    lineHeight: "20px",
    margin: "18px 0 0",
  },
  link: {
    color: emailColors.primary,
    fontWeight: 600,
    textDecoration: "underline",
  },
  note: {
    color: emailColors.muted,
    fontSize: "11px",
    lineHeight: "18px",
    margin: "26px 0 0",
  },
} satisfies Record<string, CSSProperties>;
