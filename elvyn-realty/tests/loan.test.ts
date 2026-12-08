import { describe, expect, it } from "vitest";
import { monthlyPayment } from "@/lib/finance/loan";

describe("monthlyPayment", () => {
  it("matches the standard amortisation formula", () => {
    // 120,000 at 8.5% over 20 years ≈ 1,041.39 per month
    expect(monthlyPayment(120_000, 8.5, 20)).toBeCloseTo(1041.39, 1);
  });
  it("handles a zero rate and empty inputs", () => {
    expect(monthlyPayment(120_000, 0, 10)).toBe(1000);
    expect(monthlyPayment(0, 8, 20)).toBe(0);
    expect(monthlyPayment(100_000, 8, 0)).toBe(0);
  });
});
