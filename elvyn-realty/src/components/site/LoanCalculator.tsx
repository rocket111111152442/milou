"use client";
import { useId, useMemo, useState } from "react";
import type { Lang } from "@/i18n/config";
import { whatsappLink } from "@/config/site";
import { IconWhatsApp } from "./Icons";
import { monthlyPayment } from "@/lib/finance/loan";

const T = {
  es: {
    title: "Calculadora de préstamo",
    intro: "Estime la cuota mensual de su financiamiento. Es una simulación: la tasa y las condiciones finales las fija el banco.",
    currency: "Moneda",
    price: "Precio de la propiedad",
    down: "Inicial",
    rate: "Tasa de interés anual",
    years: "Plazo",
    yearsUnit: "años",
    monthly: "Cuota mensual estimada",
    loan: "Monto a financiar",
    downAmount: "Inicial a pagar",
    interest: "Intereses totales",
    total: "Total pagado al banco",
    note: "Estimación sin seguros, comisiones ni gastos de cierre. Los bancos en República Dominicana suelen financiar entre el 70 % y el 80 % del valor; para no residentes la inicial suele ser mayor. Elvyn le puede orientar con bancos y planes de pago de los proyectos.",
    cta: "Consultar el financiamiento con Elvyn",
    wa: (s: string) => `Hola Elvyn, usé la calculadora de préstamo de la web: ${s}. Me gustaría orientación sobre el financiamiento.`,
  },
  en: {
    title: "Loan calculator",
    intro: "Estimate the monthly payment of your financing. This is a simulation: the bank sets the final rate and terms.",
    currency: "Currency",
    price: "Property price",
    down: "Down payment",
    rate: "Annual interest rate",
    years: "Term",
    yearsUnit: "years",
    monthly: "Estimated monthly payment",
    loan: "Loan amount",
    downAmount: "Down payment",
    interest: "Total interest",
    total: "Total paid to the bank",
    note: "Estimate excluding insurance, fees and closing costs. Banks in the Dominican Republic usually finance 70% to 80% of the value; non-residents are often asked for a larger down payment. Elvyn can guide you with banks and developer payment plans.",
    cta: "Ask Elvyn about financing",
    wa: (s: string) => `Hello Elvyn, I used the loan calculator on the website: ${s}. I'd like guidance on financing.`,
  },
} as const;

export function LoanCalculator({ lang, initialPrice, compact = false }: { lang: Lang; initialPrice?: number | null; compact?: boolean }) {
  const t = T[lang];
  const id = useId();
  const [currency, setCurrency] = useState<"USD" | "DOP">("USD");
  const [price, setPrice] = useState<number>(initialPrice && initialPrice > 0 ? Math.round(initialPrice) : 150_000);
  const [downPct, setDownPct] = useState(20);
  const [rate, setRate] = useState(currency === "USD" ? 8.5 : 12);
  const [years, setYears] = useState(20);

  const r = useMemo(() => {
    const down = (price * downPct) / 100;
    const loan = Math.max(price - down, 0);
    const m = monthlyPayment(loan, rate, years);
    const total = m * years * 12;
    return { down, loan, m, total, interest: Math.max(total - loan, 0) };
  }, [price, downPct, rate, years]);

  const fmt = (n: number) => `${currency === "USD" ? "US$" : "RD$"}${Math.round(n).toLocaleString("en-US")}`;
  const summary = `${t.price.toLowerCase()} ${fmt(price)}, ${t.down.toLowerCase()} ${downPct} %, ${rate} %, ${years} ${t.yearsUnit} → ${fmt(r.m)}/${lang === "es" ? "mes" : "month"}`;
  const field = "field min-h-[44px] py-2 text-[15px]";
  const label = "text-sm font-medium text-navy-800";

  return (
    <section aria-labelledby={`${id}-t`} className={`rounded-2xl border border-navy-100 bg-white ${compact ? "p-5" : "p-6 sm:p-8"} shadow-card`}>
      <h2 id={`${id}-t`} className={compact ? "text-xl font-semibold text-navy" : "text-2xl font-semibold text-navy"}>{t.title}</h2>
      <p className="mt-1.5 text-sm text-ink-muted">{t.intro}</p>
      <div className={`mt-5 grid gap-4 ${compact ? "" : "sm:grid-cols-2"}`}>
        <div>
          <span className={label}>{t.currency}</span>
          <div className="mt-1 grid grid-cols-2 gap-1.5" role="radiogroup" aria-label={t.currency}>
            {(["USD", "DOP"] as const).map((c) => (
              <button key={c} type="button" role="radio" aria-checked={currency === c} onClick={() => { setCurrency(c); setRate(c === "USD" ? 8.5 : 12); }}
                className={`min-h-[44px] rounded-lg border text-sm font-medium ${currency === c ? "border-navy bg-navy text-white" : "border-navy-200 bg-white text-navy"}`}>
                {c === "USD" ? (lang === "es" ? "US$ (dólares)" : "US$ (dollars)") : "RD$ (pesos)"}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label htmlFor={`${id}-p`} className={label}>{t.price}</label>
          <input id={`${id}-p`} inputMode="numeric" className={field} value={price ? price.toLocaleString("en-US") : ""}
            onChange={(e) => setPrice(Number(e.target.value.replace(/\D/g, "")) || 0)} />
        </div>
        <div>
          <label htmlFor={`${id}-d`} className={label}>{t.down}: <strong>{downPct} %</strong> ({fmt(r.down)})</label>
          <input id={`${id}-d`} type="range" min={0} max={90} step={5} value={downPct} onChange={(e) => setDownPct(Number(e.target.value))} className="mt-3 w-full accent-[#EB6500]" />
        </div>
        <div>
          <label htmlFor={`${id}-r`} className={label}>{t.rate} (%)</label>
          <input id={`${id}-r`} type="number" min={0} max={40} step={0.1} className={field} value={rate} onChange={(e) => setRate(Math.min(Math.max(Number(e.target.value) || 0, 0), 40))} />
        </div>
        <div className={compact ? "" : "sm:col-span-2"}>
          <label htmlFor={`${id}-y`} className={label}>{t.years}: <strong>{years} {t.yearsUnit}</strong></label>
          <input id={`${id}-y`} type="range" min={5} max={30} step={1} value={years} onChange={(e) => setYears(Number(e.target.value))} className="mt-3 w-full accent-[#EB6500]" />
        </div>
      </div>

      <div className="mt-6 rounded-xl bg-navy p-5 text-white" aria-live="polite">
        <p className="text-sm text-navy-100">{t.monthly}</p>
        <p className="mt-1 text-3xl font-bold">{fmt(r.m)}<span className="text-base font-medium text-navy-100"> / {lang === "es" ? "mes" : "month"}</span></p>
        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <div><dt className="text-navy-100">{t.loan}</dt><dd className="font-semibold">{fmt(r.loan)}</dd></div>
          <div><dt className="text-navy-100">{t.downAmount}</dt><dd className="font-semibold">{fmt(r.down)}</dd></div>
          <div><dt className="text-navy-100">{t.interest}</dt><dd className="font-semibold">{fmt(r.interest)}</dd></div>
          <div><dt className="text-navy-100">{t.total}</dt><dd className="font-semibold">{fmt(r.total)}</dd></div>
        </dl>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-ink-muted">{t.note}</p>
      <a href={whatsappLink(t.wa(summary))} target="_blank" rel="noopener noreferrer" className="btn-whatsapp mt-4 w-full sm:w-auto"><IconWhatsApp size={18} /> {t.cta}</a>
    </section>
  );
}
