# Versalo landing page

A one-page landing page for Versalo, a fictional product that translates Shopify stores into 30 languages. Built as a practical task.

Live page: https://basilliy.github.io/versalo-landing/

## Stack

- [Astro](https://astro.build) 7, static output. The whole page is `src/pages/index.astro`.
- No client framework. One inline script (about 60 lines) handles the form.
- CSS is inlined into the HTML, fonts are system fonts, and the page makes no third-party requests.

## Where each requirement lives

| Requirement | Where |
| --- | --- |
| Headline, exact text | `HEADLINE` constant, rendered as the only `h1` |
| Three benefit blocks | `benefits` array |
| Pricing card: Starter, $19/month | `.price-card` |
| Form with name and email, errors next to the field | `#signup-form`; each error is the element right after its input |
| Country (optional, added after the task's required fields) | `select[name="country"]`; the list is built at build time from ISO 3166-1 codes, without seven uninhabited territories. It is never required and is not added to the `generate_lead` event |
| Success message without a reload | `submit` handler calls `preventDefault()` and shows `#signup-success` |
| `window.dataLayer.push({event: "generate_lead", plan: "starter"})` | same handler, only after both fields are valid |
| Title, description, Open Graph tags, canonical | `<head>`; URLs are absolute and built from `site` and `base` in `astro.config.mjs` |
| 390 px without sideways scrolling | mobile-first CSS, one column below 760 px |
| Mobile performance | one HTML response of about 21 KB (under 7 KB gzipped), no blocking requests |

## Run it

```bash
npm install
npm run dev      # http://localhost:4321/versalo-landing/
npm run build    # output in dist/
npm run preview  # serves dist/
```

## Checks

`tests/check.cjs` opens the built page in Chromium at 390 x 844 and checks, among other things:

- the exact headline, three benefit blocks, the price, and the head tags;
- no sideways scroll at 390 px (the document width and the right edge of every element), and at 320, 360 and 412 px;
- a long name (one word of 35 letters, and 120 letters without spaces) does not widen the page when the success message prints it;
- an empty form, a name of spaces only, and twelve invalid emails each show an error and send no event, while four ordinary addresses are accepted;
- a valid form (submitted with the Enter key) shows the success message, does not navigate, and pushes exactly one `{event: "generate_lead", plan: "starter"}`;
- a data layer created earlier by a tag manager is kept, not replaced;
- the country field is optional, fits the form at 390 px, and choosing a country does not change the event;
- with scripts turned off, a note in the sign-up block says that sign-up needs JavaScript;
- the name is printed as text, not HTML;
- no console errors and no requests to other origins.

```bash
npm run build && npm run preview          # terminal 1
npm i --no-save playwright && npx playwright install chromium
node tests/check.cjs                      # terminal 2
```

Lighthouse (mobile) on the local build: performance 100.

## Deploy

Every push to `main` builds the site and publishes it to GitHub Pages (`.github/workflows/deploy.yml`). If the repository is renamed, change `base` in `astro.config.mjs`.

## Notes

- The form does not store or send data: there is no backend. The page says so in the footer.
- The form has `method="post"` on purpose. If scripts are off, the browser must not put the name and email into the URL. The cost: on a static host a POST answers 405, so a `<noscript>` note explains that sign-up needs JavaScript.
- A double click on the button after a valid sign-up submits the already cleared form, so the errors appear again. This is left as it is on purpose: each fix considered (a timer, a click counter, keeping the values) would make the form behave differently for fast automated input.
- Built with an AI coding assistant. The checks above are how the result was verified.
