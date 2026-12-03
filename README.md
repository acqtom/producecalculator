# Faceless YouTube earnings & payback calculator

A one-page, 5-question quiz prospects take before their sales call: uploads a week, what kind of niche they want, which RPM range (with example niches), which scenario, and which currency. The results page is a channel dashboard: switch between total earned, monthly revenue and views; tap an uploads-per-week chip to see how posting more or less changes the graph; view 3, 6 or 12 months. It marks the point the channel gets monetized, then compares the three scenarios.
It's all in `index.html`: no build step, no libraries and no outside requests. Double-click the file to open it,
or upload it to any static host.

| File | What it is |
|---|---|
| `index.html` | The page. CONFIG (all business data) sits at the top of its `<script>`. |
| `calc.mjs` | The pure calculation functions. `index.html` has an exact copy of them. |
| `sync-calc.mjs` | Copies `calc.mjs` into `index.html` after you edit the maths. |
| `calc.test.mjs` | Tests. Run `node calc.test.mjs` (Node 18 or later, nothing to install). |
| `DECISIONS.md` | Every assumption made while building it. |

## Swap in real data (about 5 minutes)

1. Open `index.html` and find `BEGIN CONFIG` (near the top of the `<script>`).
2. Replace each value marked `// TODO` with the real figure. Each one has a comment saying what it means.
   - **Money is in US dollars** (what YouTube pays). The page converts it to AUD using `currency.audPerUsd`.
   - `ramp.scenarios.*.monetizedAfterWeeks` is how many weeks after the first upload the channel starts earning (median per scenario). Conservative must be the slowest. `ramp.monetizationNote` is the sentence shown under the graph.
   - `ramp.scenarios.*.monthlyViews` takes 12 numbers: median monthly views for months 1 to 12 after the first upload, at `baselineUploadsPerWeek`. Each month must go conservative ≤ typical ≤ strong.
   - `niches` holds the **RPM ranges** prospects pick from (high / mid / lower), each with `examples`. Prospects pick a range, not a niche; the examples are just illustrations. Add or edit ranges freely.
   - Text fields still starting with `TODO` show a red **[TODO]** chip on the page. Replace the whole string.
   - `guaranteeText` is printed **word for word**. Paste it straight from the program agreement.
3. Set `studentSampleSize` and `dataAsOf` (format `YYYY-MM`). They aren't shown on the page right now, but the disclaimer can use them via `{studentSampleSize}` and `{dataAsOf}`. The disclaimer text is `CONFIG.disclaimer`.
4. When **every** number is real, set `isPlaceholder: false`. That removes "Demo data: not real student figures." from the start of the disclaimer line at the bottom.
5. Run `node calc.test.mjs` to check the edit (it reads CONFIG from `index.html`), or just open the page.
   If CONFIG breaks a rule (for example 11 months of views, or typical views above strong), a red box at the top of the page lists the problem.

Brand colours: change the CSS variables under `/* TODO: brand colours */` at the top of the `<style>` block.
There are two sets: dark (the default) and light (used when the phone is in light mode).

**Editing the maths** (not the data): edit `calc.mjs`, run `node sync-calc.mjs`, then `node calc.test.mjs`.
The tests fail if `index.html` and `calc.mjs` ever differ.

## Deploy

It's one static file, so any of these work:

- **Netlify / Vercel:** drag the folder in, or connect the repo. No build command; the publish directory is the root.
- **WordPress:** upload `index.html` to the media library or a subfolder over SFTP, then link to it. To embed it in a page, use
  `<iframe src="https://…/index.html" style="width:100%;height:2400px;border:0" title="Earnings calculator"></iframe>`.
  Inside an iframe the page can't update the browser's address bar, so "Copy my link" copies the iframe's URL instead. Linking straight to the page works better.
- **Locally:** double-click `index.html`.

The page has `<meta name="robots" content="noindex">`, because it's meant for booked prospects, not search traffic. Remove that tag if you want search engines to list it.

## URL parameters

Every input can be set from the link, and the link updates as the prospect changes things, so it can always be shared.
A link that sets `niche`, `upw`, `scenario` and `cur` opens straight on the results. (The "what kind of niche" answer only steers the next question, so it isn't in the link.) A link that answers some of them opens on the intro, and the quiz skips the answered questions. A link with just `?name=Jacob` personalises the intro.

| Parameter | Values | Default | If invalid |
|---|---|---|---|
| `niche` | an RPM range `id` from CONFIG (`high`, `mid`, `low`) | the range with the middle typical RPM (`mid`) | default |
| `upw` | uploads per week, 1–7 in steps of 0.5 | `ramp.baselineUploadsPerWeek` (3.5) | clamped to 1–7 and rounded to 0.5 |
| `scenario` | `conservative`, `typical`, `strong` | `typical` | `typical` |
| `cur` | `AUD`, `USD` | `AUD` | `AUD` |
| `name` | first name, personalises the heading | none | trimmed to 40 characters, `<` `>` removed |
| `rpm` | RPM override in US$, above 0 and up to 200 | none | ignored |
| `rate`, `mh`, `delay` | do-it-yourself comparison inputs (that panel is currently removed) | none | ignored or clamped |

Example for a booking confirmation email:
`https://example.com/calc/?name=Jacob&niche=sleep-history&upw=3.5&scenario=typical&cur=AUD`

## Tracking hooks

If the page has a `window.dataLayer` (Google Tag Manager), it pushes these events. Without one, it sends nothing:
`calc_view` (with the URL parameters), `calc_start`, `calc_answer` (each question, with the answer), `calc_complete`, `calc_change` (1 second after the last change, with every input), `calc_advanced_open`, `calc_copy_link`, `calc_download`.

## Data the team still needs to supply

- [ ] Real RPM ranges (low / typical / high) for each RPM range, and which real student niches belong in each as examples
- [ ] Monthly views for months 1–12 per scenario, as medians across students, and the sample size
- [ ] Weeks from first upload to monetization per scenario (the "1–4 weeks" claim, with the sample it comes from)
- [ ] Program price, length, the exact CMS cut %, and whether the cut continues after the program
- [ ] Produce access after the program (`keepsProduceAfter`), and its monthly cost if any (`produceUsdPerMonthAfterProgram`)
- [ ] Channel ownership wording
- [ ] Whether every student gets a pre-monetized channel
- [ ] The guarantee, word for word from the program agreement
- [ ] What the CMS cut pays for, in one line (`cmsExplainer`)
- [ ] What Produce includes during the program (`produceDuringProgram`) and the "Also included" list wording
- [ ] Realistic manual hours per ULF video, and current DIY tool prices
- [ ] Weekly hours outside Produce: coaching call, uploads, admin (`time.extraHoursPerWeek`)
- [ ] Produce minutes per video (25–35 has been quoted on calls)
- [ ] Current AUD/USD rate
- [ ] Who runs the calls (`closerName`, currently "Landon")
- [ ] Brand colours
