import "server-only";
import { env } from "@/config/env";

export interface GoogleReview {
  author: string;
  authorUrl: string | null;
  photo: string | null;
  rating: number;
  text: string;
  when: string;
}
export interface GoogleReviews {
  rating: number | null;
  count: number | null;
  reviews: GoogleReview[];
  /** Page where the visitor reads every review. */
  url: string | null;
  /** Page where the visitor writes a review (needs the place ID). */
  writeUrl: string | null;
}

type PlaceResponse = {
  rating?: number;
  userRatingCount?: number;
  googleMapsUri?: string;
  reviews?: {
    rating?: number;
    text?: { text?: string };
    originalText?: { text?: string };
    relativePublishTimeDescription?: string;
    authorAttribution?: { displayName?: string; uri?: string; photoUri?: string };
  }[];
};

/**
 * Elvyn's Google reviews via the official Places API (New): rating, count and up to 5 reviews
 * chosen by Google. Never throws: without configuration or on error, only the links are returned.
 */
export async function getGoogleReviews(lang: "es" | "en"): Promise<GoogleReviews> {
  const { apiKey, placeId, url } = env.googleReviews;
  const listUrl = url || (placeId ? `https://search.google.com/local/reviews?placeid=${encodeURIComponent(placeId)}` : null);
  const base: GoogleReviews = {
    rating: null,
    count: null,
    reviews: [],
    url: listUrl,
    writeUrl: placeId ? `https://search.google.com/local/writereview?placeid=${encodeURIComponent(placeId)}` : null,
  };
  if (!apiKey || !placeId) return base;
  try {
    const res = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?languageCode=${lang}`, {
      headers: { "X-Goog-Api-Key": apiKey, "X-Goog-FieldMask": "rating,userRatingCount,reviews,googleMapsUri" },
      next: { revalidate: 60 * 60 * 24 },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) {
      console.warn("[google-reviews] Places API status", res.status);
      return base;
    }
    const d = (await res.json()) as PlaceResponse;
    return {
      ...base,
      url: base.url ?? d.googleMapsUri ?? null,
      rating: typeof d.rating === "number" ? d.rating : null,
      count: typeof d.userRatingCount === "number" ? d.userRatingCount : null,
      reviews: (d.reviews ?? [])
        .map((r) => ({
          author: r.authorAttribution?.displayName ?? "",
          authorUrl: r.authorAttribution?.uri ?? null,
          photo: r.authorAttribution?.photoUri ?? null,
          rating: r.rating ?? 0,
          text: (r.text?.text ?? r.originalText?.text ?? "").trim(),
          when: r.relativePublishTimeDescription ?? "",
        }))
        .filter((r) => r.author && r.rating > 0),
    };
  } catch (e) {
    console.warn("[google-reviews] Places API unreachable", (e as Error).name);
    return base;
  }
}
