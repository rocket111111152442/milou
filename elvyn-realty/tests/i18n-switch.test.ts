import { describe, expect, it } from "vitest";
import { switchLangPath } from "@/i18n/config";

describe("language switcher", () => {
  it("maps Spanish pages to English slugs", () => {
    expect(switchLangPath("/es/nosotros", "en")).toBe("/en/about");
    expect(switchLangPath("/es/propiedad/casa-1", "en")).toBe("/en/property/casa-1");
    expect(switchLangPath("/es", "en")).toBe("/en");
  });
  it("maps English pages back to Spanish slugs", () => {
    expect(switchLangPath("/en/about", "es")).toBe("/nosotros");
    expect(switchLangPath("/en/property/casa-1", "es")).toBe("/propiedad/casa-1");
    expect(switchLangPath("/en/mortgage-calculator", "es")).toBe("/calculadora");
    expect(switchLangPath("/en", "es")).toBe("/");
  });
});
