import { describe, expect, it } from "vitest";

import { Decimal, formatINR, fromPaise, money, round, roundRupee, sum, toDbString, toPaise } from "./index";

describe("money", () => {
  it("parses strings with symbol and Indian commas", () => {
    expect(money("₹1,23,456.50").toFixed(2)).toBe("123456.50");
    expect(money(" 1234 ").toFixed(2)).toBe("1234.00");
    expect(money("-500").toFixed(2)).toBe("-500.00");
  });

  it("rejects garbage", () => {
    expect(() => money("12abc")).toThrow(RangeError);
    expect(() => money(Number.NaN)).toThrow(RangeError);
  });

  it("does exact decimal arithmetic", () => {
    expect(money("0.1").plus("0.2").toString()).toBe("0.3");
    expect(sum(["0.1", "0.2", 0.3]).toFixed(2)).toBe("0.60");
  });

  it("rounds half-up", () => {
    expect(round("2.345").toFixed(2)).toBe("2.35");
    expect(round("2.344").toFixed(2)).toBe("2.34");
    expect(round("-2.345").toFixed(2)).toBe("-2.35");
    expect(roundRupee("1799.5").toFixed(0)).toBe("1800");
    expect(roundRupee("1799.49").toFixed(0)).toBe("1799");
  });

  it("converts to and from paise", () => {
    expect(toPaise("1234.567")).toBe(123457n);
    expect(fromPaise(123457n).toFixed(2)).toBe("1234.57");
    expect(toDbString(new Decimal("10"))).toBe("10.00");
  });
});

describe("formatINR", () => {
  it.each([
    ["0", "₹0.00"],
    ["5", "₹5.00"],
    ["999", "₹999.00"],
    ["1000", "₹1,000.00"],
    ["100000", "₹1,00,000.00"],
    ["1234567.8", "₹12,34,567.80"],
    ["123456789.005", "₹12,34,56,789.01"],
    ["-50000", "-₹50,000.00"],
    ["-0.001", "₹0.00"],
  ])("%s → %s", (input, expected) => {
    expect(formatINR(input)).toBe(expected);
  });

  it("is exact beyond Number precision", () => {
    expect(formatINR("98765432109876543.21")).toBe("₹98,76,54,32,10,98,76,543.21");
  });

  it("supports options", () => {
    expect(formatINR("1234567.89", { decimals: 0 })).toBe("₹12,34,568");
    expect(formatINR("1234.5", { symbol: false })).toBe("1,234.50");
  });
});
