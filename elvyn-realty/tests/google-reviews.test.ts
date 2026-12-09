import { afterEach, describe, expect, it, vi } from "vitest";

async function load(vars: Record<string, string>) {
  vi.resetModules();
  for (const [k, v] of Object.entries(vars)) vi.stubEnv(k, v);
  return import("@/lib/reviews/google");
}
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("Google reviews", () => {
  it("returns nothing to show without configuration", async () => {
    const { getGoogleReviews } = await load({ GOOGLE_REVIEWS_URL: "", GOOGLE_PLACE_ID: "", GOOGLE_PLACES_API_KEY: "" });
    expect((await getGoogleReviews("es")).url).toBeNull();
  });
  it("gives only the links when the API key is missing", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const { getGoogleReviews } = await load({ GOOGLE_REVIEWS_URL: "", GOOGLE_PLACE_ID: "ChIJtest", GOOGLE_PLACES_API_KEY: "" });
    const g = await getGoogleReviews("es");
    expect(g.url).toBe("https://search.google.com/local/reviews?placeid=ChIJtest");
    expect(g.writeUrl).toBe("https://search.google.com/local/writereview?placeid=ChIJtest");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
  it("maps the Places API answer and keeps the key out of the URL", async () => {
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({
      rating: 4.9, userRatingCount: 37, googleMapsUri: "https://maps.google.com/?cid=1",
      reviews: [{ rating: 5, text: { text: "Muy profesional" }, relativePublishTimeDescription: "hace 2 meses", authorAttribution: { displayName: "Ana P.", uri: "https://g/ana", photoUri: "https://lh3/ana" } }, { rating: 4 }],
    })));
    vi.stubGlobal("fetch", fetchSpy);
    const { getGoogleReviews } = await load({ GOOGLE_REVIEWS_URL: "", GOOGLE_PLACE_ID: "ChIJtest", GOOGLE_PLACES_API_KEY: "k-123" });
    const g = await getGoogleReviews("es");
    expect(g).toMatchObject({ rating: 4.9, count: 37, reviews: [{ author: "Ana P.", rating: 5, text: "Muy profesional", when: "hace 2 meses" }] });
    const [url, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).not.toContain("k-123");
    expect((init.headers as Record<string, string>)["X-Goog-Api-Key"]).toBe("k-123");
  });
  it("falls back to the links when Google answers with an error", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 403 })));
    const { getGoogleReviews } = await load({ GOOGLE_REVIEWS_URL: "https://g.page/r/x/review", GOOGLE_PLACE_ID: "ChIJtest", GOOGLE_PLACES_API_KEY: "k" });
    const g = await getGoogleReviews("en");
    expect(g.reviews).toEqual([]);
    expect(g.url).toBe("https://g.page/r/x/review");
  });
});
