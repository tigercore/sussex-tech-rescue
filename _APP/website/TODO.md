# Website to-do

Parked SEO and AI search (GEO) work for the Sussex Tech Rescue site.

## On the site

- [ ] Add a share image (`og:image`) so links in WhatsApp, Facebook and texts show a picture
- [ ] Add the street address (42 Commercial Road) and postcode to the LocalBusiness schema in `src/_includes/partials/schema.njk`
- [x] Add the Google Business Profile and Facebook links to `sameAs` in the schema
- [x] Add `noindex` to `/business-it-support/` and `/web-design-local-seo/` and drop them from the sitemap (URLs kept live, no redirects). Planned for 13 Jan 2027 (see SEO-CHANGES-2026-11-18.md), brought forward on 11 Dec 2026 because business IT is not the audience
- [ ] Add FAQPage schema to the FAQ sections (`src/_includes/partials/faqs.njk`)
- [x] Keep the 404 and thank-you pages out of search results (`noindex`)
- [ ] Set the Google reviews environment variables on Netlify (see README, "Google reviews")

## Off the site

- [ ] Set up and verify a Google Business Profile
- [ ] Ask happy customers for Google reviews
- [x] Set up a Facebook page (facebook.com/sussextechrescue)
- [ ] List the business on Bing Places, Yell and Nextdoor, using exactly the same name, address and phone number everywhere
- [x] Google Search Console set up
- [ ] Submit `https://sussextechrescue.co.uk/sitemap.xml` in Search Console, if it hasn't been submitted already
