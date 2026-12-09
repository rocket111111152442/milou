import { describe, expect, it } from "vitest";
import { parseAnswer, question } from "@/lib/ai/funnel";
import { applyAnswer } from "@/lib/ai/guided";

const land = () => ({ intent: "buy", property_types: ["land"] }) as any;

describe("budget step with currency choice", () => {
  it("shows Elvyn's land ranges in US$ plus a pesos button", () => {
    expect(question("budget", land(), "es").options).toEqual([
      "US$10,000 – 25,000", "US$25,001 – 50,000", "US$50,001 – 99,999", "US$100,000 o más", "Ver en pesos (RD$)",
    ]);
  });
  it("switches to RD$ ranges and stores the budget in DOP", () => {
    const p = land();
    const t = parseAnswer("budget", "Ver en pesos (RD$)", p, "es")!;
    applyAnswer(p, "budget", t);
    expect(p.budget_max).toBeUndefined();
    const opts = question("budget", p, "es").options;
    expect(opts[0]).toBe("RD$600,000 – 1,500,000");
    expect(opts.at(-1)).toBe("Ver en dólares (US$)");
    const a = parseAnswer("budget", opts[1], p, "es")!;
    expect(a.set).toMatchObject({ budget_min: 1_500_000, budget_max: 3_000_000, currency: "DOP" });
  });
  it("uses Elvyn's apartment, villa and commercial ranges", () => {
    expect(question("budget", { intent: "buy", property_types: ["apartment"] } as any, "es").options.slice(0, 3)).toEqual(["US$45,000 – 99,999", "US$100,000 – 199,999", "US$200,000 o más"]);
    expect(question("budget", { intent: "buy", property_types: ["villa"] } as any, "es").options).toHaveLength(5);
    expect(question("budget", { intent: "buy", property_types: ["commercial"] } as any, "es").options.slice(0, 2)).toEqual(["US$10,000 – 99,999", "US$100,000 o más"]);
  });
});

describe("rent budget", () => {
  it("uses Elvyn's rent ranges in US$ and RD$", () => {
    const p = { intent: "rent", property_types: ["apartment"] } as any;
    expect(question("budget", p, "es").options).toEqual(["US$300 – 1,000 al mes", "US$1,001 o más al mes", "Ver en pesos (RD$)"]);
    applyAnswer(p, "budget", parseAnswer("budget", "Ver en pesos (RD$)", p, "es")!);
    expect(question("budget", p, "es").options.slice(0, 2)).toEqual(["RD$18,000 – 60,000 al mes", "RD$60,000 o más al mes"]);
  });
});
