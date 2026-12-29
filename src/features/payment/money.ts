const ZERO_DECIMAL_CURRENCIES = new Set(["JPY", "KRW"]);

function minorUnitExponent(currency: string) {
  return ZERO_DECIMAL_CURRENCIES.has(currency.toUpperCase()) ? 0 : 2;
}

/**
 * Converts a decimal price stored as text into the integer minor units used
 * by CGACPay, without going through floating point arithmetic.
 */
export function toMinorUnits(value: string, currency: string) {
  const exponent = minorUnitExponent(currency);
  const match = /^(\d+)(?:\.(\d+))?$/.exec(value.trim());
  if (!match) throw new Error("The payment amount is not valid.");

  const whole = match[1];
  const fraction = match[2] ?? "";
  if (fraction.slice(exponent).replace(/0+$/, "")) {
    throw new Error("The payment amount has too many decimal places.");
  }

  const digits = `${whole}${fraction.slice(0, exponent).padEnd(exponent, "0")}`;
  const amount = Number(digits);
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new Error("The payment amount is not valid.");
  }
  return amount;
}
