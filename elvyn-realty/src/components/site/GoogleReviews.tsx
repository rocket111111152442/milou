import type { Lang } from "@/i18n/config";
import { getGoogleReviews } from "@/lib/reviews/google";
import { IconArrowRight } from "./Icons";

const T = {
  es: { eyebrow: "Opiniones", title: "Lo que dicen nuestros clientes en Google", reviews: (n: number) => `${n} reseñas en Google`, all: "Ver las reseñas en Google", write: "Dejar una reseña", more: "Leer más", stars: (n: number) => `${n} de 5 estrellas`, ctaOnly: "Lea las opiniones de nuestros clientes directamente en Google." },
  en: { eyebrow: "Reviews", title: "What our clients say on Google", reviews: (n: number) => `${n} Google reviews`, all: "See the reviews on Google", write: "Write a review", more: "Read more", stars: (n: number) => `${n} out of 5 stars`, ctaOnly: "Read what our clients say, directly on Google." },
};

function Stars({ value, size = 18 }: { value: number; size?: number }) {
  return (
    <span className="inline-flex text-[#F5A623]" aria-hidden>
      {[1, 2, 3, 4, 5].map((i) => (
        <svg key={i} width={size} height={size} viewBox="0 0 24 24" fill={value >= i - 0.25 ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.5">
          <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z" />
        </svg>
      ))}
    </span>
  );
}

const GoogleG = () => (
  <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden>
    <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
    <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
    <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2A12 12 0 0 1 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
    <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3a12 12 0 0 1-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
  </svg>
);

/** Elvyn's Google reviews (official Places API). Renders nothing when no Google link is configured. */
export async function GoogleReviews({ lang }: { lang: Lang }) {
  const g = await getGoogleReviews(lang);
  if (!g.url) return null;
  const t = T[lang];
  const ext = { target: "_blank", rel: "noopener noreferrer" } as const;
  const button = (
    <a href={g.url} {...ext} className="btn-primary group">
      <GoogleG /> {t.all} <IconArrowRight size={16} className="transition-transform group-hover:translate-x-1" />
    </a>
  );
  return (
    <section className="py-12 sm:py-20" aria-labelledby="reviews-title">
      <div className="container">
        <div className="flex flex-wrap items-end justify-between gap-6" data-reveal>
          <div className="max-w-2xl">
            <p className="eyebrow">{t.eyebrow}</p>
            <h2 id="reviews-title" className="mt-3 font-display text-3xl font-semibold leading-tight sm:text-5xl">{t.title}</h2>
            {g.rating != null ? (
              <p className="mt-4 flex flex-wrap items-center gap-3 text-ink">
                <span className="font-display text-3xl font-semibold text-navy">{g.rating.toFixed(1)}</span>
                <Stars value={g.rating} size={22} />
                <span className="sr-only">{t.stars(g.rating)}</span>
                {g.count != null && <span className="text-ink-muted">· {t.reviews(g.count)}</span>}
              </p>
            ) : (
              <p className="mt-4 text-lg text-ink-muted">{t.ctaOnly}</p>
            )}
          </div>
          <div className="flex flex-wrap gap-3">
            {button}
            {g.writeUrl && <a href={g.writeUrl} {...ext} className="btn-outline">{t.write}</a>}
          </div>
        </div>

        {g.reviews.length > 0 && (
          <ul className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {g.reviews.map((r, i) => (
              <li key={i} className="flex h-full flex-col rounded-2xl border border-navy-100 bg-white p-6 shadow-card" data-reveal style={{ ["--d" as string]: `${i * 90}ms` }}>
                <div className="flex items-center gap-3">
                  {r.photo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={r.photo} alt="" width={40} height={40} loading="lazy" referrerPolicy="no-referrer" className="h-10 w-10 rounded-full object-cover" />
                  ) : (
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-brand-50 font-semibold text-brand-600">{r.author.charAt(0)}</span>
                  )}
                  <div className="min-w-0">
                    {r.authorUrl ? <a href={r.authorUrl} {...ext} className="block truncate font-semibold text-navy hover:underline">{r.author}</a> : <p className="truncate font-semibold text-navy">{r.author}</p>}
                    <p className="text-xs text-ink-muted">{r.when}</p>
                  </div>
                </div>
                <p className="mt-3 flex items-center gap-2"><Stars value={r.rating} size={16} /><span className="sr-only">{t.stars(r.rating)}</span></p>
                {r.text && <p className="mt-3 line-clamp-6 text-sm leading-relaxed text-ink">{r.text}</p>}
                <p className="mt-auto flex items-center gap-1.5 pt-4 text-xs text-ink-muted"><GoogleG /> Google</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
