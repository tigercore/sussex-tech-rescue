// Google reviews, fetched from the Google Places API each time the site is built.
//
// Netlify rebuilds the site once a week (netlify/functions/refresh-reviews.mjs), so new reviews
// appear within a week without anyone touching the code. Visitors' browsers never contact Google:
// the reviews are baked into the page as plain HTML, so no cookies and no consent needed.
//
// Needs two environment variables (Netlify: Site configuration > Environment variables):
//   GOOGLE_PLACES_API_KEY  a Google Cloud API key with the "Places API (New)" enabled
//   GOOGLE_PLACE_ID        the Place ID of the Google Business Profile
// Without them, or if Google can't be reached, the build carries on and the reviews section
// falls back to src/_data/reviews.json (and stays hidden if that is empty too).
//
// To preview the design locally without a key: REVIEWS_PREVIEW=1 npm start
import fs from "node:fs";

const CACHE_FILE = ".cache/google-reviews.json";
const CACHE_HOURS = 6; // local only: stops `npm start` calling Google on every save
const MAX_CHARS = 255; // about the length of a short review; longer reviews are shortened, with a link to read them in full

const sample = {
  rating: 5,
  count: 1,
  url: "https://maps.google.com/",
  writeUrl: "https://maps.google.com/",
  reviews: [
    {
      name: "Sample Reviewer",
      rating: 5,
      date: "November 2026",
      text: "This is a preview of how a Google review will look. Ryan came round the same day, sorted out the printer and the Wi-Fi, and explained everything without any jargon. Would definitely recommend.",
      shortened: false,
      url: "https://maps.google.com/",
    },
  ],
};

function shorten(text) {
  if (text.length <= MAX_CHARS) return { text, shortened: false };
  const cut = text.slice(0, MAX_CHARS).replace(/\s+\S*$/, "").replace(/[,;:.\s]+$/, "");
  return { text: `${cut}…`, shortened: true };
}

function tidy(place) {
  const url = place.googleMapsLinks?.reviewsUri || place.googleMapsUri || null;
  const reviews = (place.reviews || [])
    .map((r) => ({ r, text: (r.originalText?.text || r.text?.text || "").trim() }))
    // A star rating with no words doesn't make a quote, so show the written ones. Don't filter
    // by stars: UK consumer law (DMCC Act 2024) treats hiding bad reviews as misleading.
    .filter(({ text }) => text)
    .map(({ r, text }) => ({
      name: r.authorAttribution?.displayName || "A Google reviewer",
      rating: r.rating,
      date: r.publishTime ? new Date(r.publishTime).toLocaleDateString("en-GB", { month: "long", year: "numeric" }) : "",
      url: r.authorAttribution?.uri || url,
      ...shorten(text),
    }));
  return {
    rating: place.rating || null,
    count: place.userRatingCount || 0,
    url,
    writeUrl: place.googleMapsLinks?.writeAReviewUri || url,
    reviews,
  };
}

function readCache(maxHours) {
  try {
    const { savedAt, data } = JSON.parse(fs.readFileSync(CACHE_FILE, "utf8"));
    if (Date.now() - savedAt < maxHours * 3600e3) return data;
  } catch {}
  return null;
}

// Free route (no Google Cloud card): Featurable (featurable.com) reads the Google Business Profile
// and serves the reviews as a public JSON feed, refreshed by them every 48 hours. Set
// featurableWidgetId in site.json (Featurable: widget > Embed > API; the FEATURABLE_WIDGET_ID
// env var overrides it) and it takes priority over the Places API.
const site = JSON.parse(fs.readFileSync(new URL("./site.json", import.meta.url), "utf8"));
const handCopied = JSON.parse(fs.readFileSync(new URL("./reviews.json", import.meta.url), "utf8"));

async function fromFeaturable(id) {
  const res = await fetch(`https://api.featurable.com/v1/widgets/${encodeURIComponent(id)}`, {
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 300)}`);
  const body = await res.json();
  if (!body.success || !Array.isArray(body.reviews)) throw new Error("feed answered without reviews");
  const url = site.googleReviews;
  const reviews = body.reviews
    .map((r) => ({ r, text: (r.comment || "").trim() }))
    // Written reviews only, any star rating (see the note in tidy() below)
    .filter(({ r, text }) => text && !r.reviewer?.isAnonymous)
    .sort((a, b) => new Date(b.r.createTime || 0) - new Date(a.r.createTime || 0))
    .map(({ r, text }) => ({
      // Capitalise each word ("Sarah ashby" -> "Sarah Ashby")
      name: (r.reviewer?.displayName || "A Google reviewer").replace(/(^|[\s-])(\p{Ll})/gu, (m, a, b) => a + b.toUpperCase()),
      rating: r.starRating,
      date: r.createTime ? new Date(r.createTime).toLocaleDateString("en-GB", { month: "long", year: "numeric" }) : "",
      url,
      ...shorten(text),
    }));
  const names = new Set(reviews.map((r) => r.name.toLowerCase()));
  return {
    rating: body.averageRating || null,
    count: body.totalReviewCount || 0,
    url,
    writeUrl: site.googleWriteReview || url,
    reviews,
    // Reviews typed into reviews.json that the feed doesn't already show (e.g. sent by text)
    extra: handCopied.filter((r) => !names.has((r.name || "").toLowerCase())),
  };
}

export default async function () {
  if (process.env.REVIEWS_PREVIEW) return sample;

  const featurableId = process.env.FEATURABLE_WIDGET_ID || site.featurableWidgetId;
  if (featurableId) {
    const local = process.env.NETLIFY !== "true";
    const cached = local && readCache(CACHE_HOURS);
    if (cached?.extra) return cached;
    try {
      const data = await fromFeaturable(featurableId);
      if (data.reviews.length && data.rating) {
        console.log(`[google reviews] Featurable: ${data.count} ratings, ${data.reviews.length} written reviews shown`);
        if (local) {
          fs.mkdirSync(".cache", { recursive: true });
          fs.writeFileSync(CACHE_FILE, JSON.stringify({ savedAt: Date.now(), data }));
        }
        return data;
      }
      console.warn("[google reviews] Featurable feed was empty, using the hand-copied reviews");
    } catch (err) {
      console.warn(`[google reviews] Featurable feed failed, using the hand-copied reviews: ${err.message}`);
    }
    return null;
  }

  const key = process.env.GOOGLE_PLACES_API_KEY;
  const placeId = process.env.GOOGLE_PLACE_ID;
  if (!key || !placeId) {
    console.log("[google reviews] GOOGLE_PLACES_API_KEY or GOOGLE_PLACE_ID not set, skipping");
    return null;
  }

  const onNetlify = process.env.NETLIFY === "true";
  if (!onNetlify) {
    const cached = readCache(CACHE_HOURS);
    if (cached) return cached;
  }

  try {
    const res = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}?languageCode=en-GB&regionCode=GB`, {
      headers: {
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask": "rating,userRatingCount,reviews,googleMapsUri,googleMapsLinks",
      },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 300)}`);
    const data = tidy(await res.json());
    console.log(`[google reviews] ${data.count} ratings, ${data.reviews.length} written reviews shown`);
    if (!onNetlify) {
      fs.mkdirSync(".cache", { recursive: true });
      fs.writeFileSync(CACHE_FILE, JSON.stringify({ savedAt: Date.now(), data }));
    }
    return data;
  } catch (err) {
    // Never break the build over reviews: fall back to the last copy, or hide the section
    console.warn(`[google reviews] couldn't fetch, carrying on without them: ${err.message}`);
    return onNetlify ? null : readCache(24 * 365);
  }
}
