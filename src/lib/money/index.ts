/**
 * Money helpers. Never use JS `number` for money arithmetic.
 *
 * - Amounts are `Decimal` in code and `numeric(14,2)` in the database.
 * - Values cross the database boundary as strings, e.g. "12345.50".
 * - Rounding is half-up to 2 places (paise) unless stated otherwise.
 */
import DecimalBase from "decimal.js";

export const Decimal = DecimalBase.clone({ precision: 40, rounding: DecimalBase.ROUND_HALF_UP });
export type Decimal = InstanceType<typeof Decimal>;
export type MoneyInput = Decimal | string | number;

/** Parse a value into a Decimal. Accepts "₹1,23,456.50", "1234.5", 1234.5. */
export function money(value: MoneyInput): Decimal {
  if (value instanceof Decimal) return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new RangeError(`Invalid amount: ${value}`);
    return new Decimal(value);
  }
  const cleaned = value.replace(/[₹,\s]/g, "").replace(/^INR/i, "");
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) throw new RangeError(`Invalid amount: "${value}"`);
  return new Decimal(cleaned);
}

/** Round to `places` decimal places, half-up. */
export function round(value: MoneyInput, places = 2): Decimal {
  return money(value).toDecimalPlaces(places, Decimal.ROUND_HALF_UP);
}

/** Round to the nearest whole rupee, half-up (used for statutory figures). */
export function roundRupee(value: MoneyInput): Decimal {
  return round(value, 0);
}

export function sum(values: MoneyInput[]): Decimal {
  return values.reduce<Decimal>((acc, v) => acc.plus(money(v)), new Decimal(0));
}

export function toPaise(value: MoneyInput): bigint {
  return BigInt(round(value).times(100).toFixed(0));
}

export function fromPaise(paise: bigint | number): Decimal {
  return new Decimal(paise.toString()).dividedBy(100);
}

/** String for storing in a numeric column: fixed 2 places. */
export function toDbString(value: MoneyInput): string {
  return round(value).toFixed(2);
}

/** Group an integer string the Indian way: 12,34,56,789. */
function groupIndian(intPart: string): string {
  if (intPart.length <= 3) return intPart;
  const last3 = intPart.slice(-3);
  const rest = intPart.slice(0, -3);
  return `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",")},${last3}`;
}

export interface FormatInrOptions {
  /** Decimal places to show. Default 2. */
  decimals?: number;
  /** Prefix with ₹. Default true. */
  symbol?: boolean;
}

/** Format as Indian rupees, e.g. "₹12,34,567.80" or "-₹500.00". Exact for any size. */
export function formatINR(value: MoneyInput, options: FormatInrOptions = {}): string {
  const { decimals = 2, symbol = true } = options;
  const rounded = round(value, decimals);
  const negative = rounded.isNegative() && !rounded.isZero();
  const [intPart = "0", fracPart] = rounded.abs().toFixed(decimals).split(".");
  const body = groupIndian(intPart) + (fracPart ? `.${fracPart}` : "");
  return `${negative ? "-" : ""}${symbol ? "₹" : ""}${body}`;
}
