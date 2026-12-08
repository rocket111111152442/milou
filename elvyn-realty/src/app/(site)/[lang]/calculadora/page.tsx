import type { Metadata } from "next";
import { isLang, type Lang } from "@/i18n/config";
import { pageMetadata } from "@/lib/seo/metadata";
import { PageHero } from "@/components/site/PageHero";
import { LoanCalculator } from "@/components/site/LoanCalculator";

type Props = { params: Promise<{ lang: string }> };

const COPY = {
  es: { title: "Calculadora de préstamo hipotecario", sub: "Simule la cuota mensual de su compra en República Dominicana.", desc: "Calcule la cuota mensual estimada de un préstamo hipotecario para comprar una propiedad en República Dominicana." },
  en: { title: "Mortgage calculator", sub: "Estimate the monthly payment for your purchase in the Dominican Republic.", desc: "Estimate the monthly payment of a mortgage to buy a property in the Dominican Republic." },
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang: raw } = await params;
  const lang: Lang = isLang(raw) ? raw : "es";
  return pageMetadata({ lang, route: "calculator", title: COPY[lang].title, description: COPY[lang].desc });
}

export default async function Calculator({ params }: Props) {
  const { lang: raw } = await params;
  const lang: Lang = isLang(raw) ? raw : "es";
  return (
    <>
      <PageHero title={COPY[lang].title} subtitle={COPY[lang].sub} />
      <div className="container max-w-3xl py-14">
        <LoanCalculator lang={lang} />
      </div>
    </>
  );
}
