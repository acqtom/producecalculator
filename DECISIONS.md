# Decisions and assumptions

## Fourth version

51. **Removed at the client's request:** the "Where the money goes" breakdown, every payback figure (hero tile, "Paid back" graph marker, scenario tiles, PNG), the "What's included, no hidden costs" panel, and the "Doing it yourself vs. with the program" comparison, together with the fine-tune fields that only fed it (time value, manual hours, DIY delay). The maths for payback and DIY is still in calc.mjs and tested. The `rate`, `mh` and `delay` link parameters are still accepted but do nothing visible.
52. **The CMS cut is still disclosed:** the line under the big number reads "After the 10% CMS cut, before tax" (the % comes from CONFIG), and each month's tooltip shows the cut. With the costs panel gone, that's the only place a prospect sees it, so don't remove it.
53. **CONFIG fields no longer shown on the page:** `guaranteeText`, `keepsProduceAfter`, `channelOwnership`, `produceDuringProgram`, `cmsExplainer`, `included`, `preMonetizedChannel` (still used in the maths), `diy.*`, `studentSampleSize`, `dataAsOf` (unless used in the disclaimer). Kept in CONFIG so the panels can come back.

## Third version

46. **The niche question became two:** "What kind of niche do you want?" (highest RPM / enjoy it but still pays decently / just enjoy it), then "What RPM range do you want to go for?". Prospects pick a range, never a niche. Each range lists example niches, and a "Not sure yet" option uses the middle range, so nobody is stuck if their idea isn't listed. The first answer marks the matching range "Suggested" (highest RPM → high, enjoy but pays → mid, just enjoy → no suggestion). That answer isn't stored in the link.
47. **Placeholder RPM ranges** come from the old per-niche placeholders: high = finance (10/18/30); mid = true crime, sleep history, science (4/7/14); lower = sleep stories, study (2/4/9). All TODO.
48. **Results are a channel dashboard in the page's own style,** not a copy of YouTube Studio, and there's **no YouTube logo**. A page that looks like a real YouTube earnings screen showing projected money works as a fake earnings screenshot once it's saved or shared, and the logo implies YouTube endorses it. The dashboard is labelled "Estimate", and the PNG says "projected estimate, not real earnings".
49. **Dashboard view state** (metric tab, 3/6/12-month range) isn't stored in the link. The uploads chips are (`upw`).
50. **The yellow demo banner, the long disclaimer, the sample size / data date line and "How these numbers work" were removed** at the client's request, replaced by one short disclaimer line at the bottom. Safeguard kept: while `isPlaceholder` is true, that line starts with "Demo data: not real student figures."

36. **Quiz flow:** intro, then 4 questions (uploads a week, niche, scenario, currency), then results. Each answer moves to the next question. Answer chips on the results page jump back to one question and return. The old two-column form layout is gone.
37. **Upload choices are 1, 2, 3.5, 5 and 7 a week.** Finer steps (any half step from 1 to 7) are under "Fine-tune the numbers".
38. **No question is pre-selected.** The brief's defaults (middle-RPM niche, 3.5 uploads, typical, AUD) still apply to links that leave a value out once the quiz is complete. Typical carries a "Start here" badge, and Strong says "Fewer students get here".
39. **Niche question:** sorted by typical RPM, highest first, with a "Highest RPM" badge on the top one. The hint says a niche you'll stick with matters more than the RPM, without pushing the highest one.
40. **Monetization is in weeks, not months** (`monetizedAfterWeeks`; placeholders 4 / 2 / 1 for conservative / typical / strong, from "1–4 weeks"). In the month it happens, only the part of the month after that point earns: share = clamp(month − weeks ÷ 4.33, 0, 1). The graph shades the building period and draws a green "Monetized · week N" line.
41. **Views per video is shown, not asked.** It's total views over 12 months ÷ videos uploaded (uploads × 4.33 × 12). Because views scale linearly with uploads, it's the same at any cadence, so it describes each scenario. Letting prospects type in their own views per video would invite inflated numbers.
42. **Dark theme only.** The brand look is dark, so the light colour scheme was dropped. Contrast still meets AA.
43. **The look follows blakeryan.co** (dark green-black, faint grid, green italic accent, pill buttons), but not its hero copy ("$10K/Month … in 90 Days") or its "Apply Now" button. Both break the brief's compliance rules.
44. **System fonts only.** The site's display font would be an outside request.
45. **Visible vs. collapsed:** the costs panels ("Where the money goes", "What's included, no hidden costs") stay open, because hiding costs from a prospect checking the ROI would look evasive. The do-it-yourself comparison and the fine-tune controls are collapsed, to keep the page simple to read.

Where the brief was unclear, I took the more conservative and more honest option. Each choice is listed here.

## Structure

1. **calc.mjs is copied into index.html, not imported.** Browsers block ES-module imports from `file://` pages, and the page has to work when double-clicked. `sync-calc.mjs` copies the block between the `BEGIN/END CALC` markers, and a test fails if the two copies differ. No build step is needed to *run* the page.
2. **The tests read CONFIG straight from index.html,** so they check the data that actually ships, not a copy of it.
3. **`validateConfig` runs on page load.** A broken edit (wrong number of months, typical views above strong, RPM low above high, a banned word in program text) shows a red box at the top of the page. The tool is meant to be edited by people who aren't developers.
4. **`noindex` meta tag.** This is a pre-call asset for booked prospects, not a search landing page.

## Model

5. **Program months = ceil(lengthDays / 30).** 90 days counts as 3 months and 180 as 6. This only matters when `cmsCutAfterProgram` is false.
6. **Added `time.extraHoursPerWeek` (placeholder: 2).** The brief's formula counts only Produce minutes (about 1.75 h a week at 3.5 uploads). That leaves out the weekly coaching call, uploading, titles and comments, and inflates "$ per hour" several times over. It's added to **both** the program and DIY hours. Set it to 0 to get the brief's exact formula.
7. **Added `program.produceUsdPerMonthAfterProgram` (placeholder: null, treated as $0).** The DIY side pays for tools every month, so if Produce costs money after the program, leaving it out of the program side would be lopsided. When set, it comes off net from the first month after the program, and it counts toward payback.
8. **Payback counts from the first upload, not from the day someone joins.** The ramp data is indexed that way. The "How these numbers work" section says so.
9. **DIY gets no pre-monetized channel.** DIY revenue in month m = views[m − delay] ÷ 1000 × RPM, counted only once (m − delay) ≥ monetizedFromMonth. A pre-monetized channel is a program benefit.
10. **DIY uses the same RPM as the program,** even though the CMS claims to route channels to higher-RPM countries. Giving the program a higher RPM would be an unmeasured claim. This choice is the conservative one for the program.
11. **The RPM override applies to all three scenarios,** so the scenario table then differs only by views. The hint says so.
12. **Scenario → RPM stacking** (conservative = low RPM *and* the low ramp) is kept as the brief specifies.
13. **The 12-month comparison when `showPrice` is false.** The program column shows the running total *before* the fee, and the row label says so. The written summary still says honestly which side comes out ahead *after* the fee, but leaves out the dollar gap, because the gap would give away the price.
14. **Time value.** The brief's sections 4 and 6 conflict: section 6 always shows "$ per hour of work" in the headline, while section 4 says entering a time value "unlocks" the effective hourly rate. I always show the per-hour figure, since it comes only from their inputs. The time value adds a "value of your time" row and a time-inclusive verdict to the DIY panel.
15. **The hourly value is in the selected currency.** Switching currency converts it (US$40 becomes A$61), so its meaning doesn't silently change.
16. **Per-hour is shown only when month 12 has revenue,** as the brief says.
17. **The over-40-hours warning uses total DIY hours** (manual video hours plus the weekly extras).

## Inputs and URL

18. **Default niche:** sort by typical RPM and take index floor((n − 1) / 2), which is the *lower* middle when the count is even. Ties keep CONFIG order. With the placeholder data that's Sleep history (US$7).
19. **Default uploads = `ramp.baselineUploadsPerWeek`** (3.5), so the default view is the unscaled student median.
20. **Uploads snap to 0.5 steps** and are clamped to 1–7. Case matters for `scenario` (`STRONG` falls back to typical). `cur` is not case-sensitive.
21. **Every input goes through the same parser as the URL** (`parseParams(serializeParams(state))`), so a typed value and a linked value are validated the same way.
22. **`name`** is cut to 40 characters, has `<`, `>` and control characters removed, and is only ever written with `textContent`.
23. **The RPM override is in US$** (it's labelled so). YouTube RPM is defined in USD here, and every CONFIG RPM is USD.

## Display

24. **Rounding:** convert to the display currency first, then round: whole dollars, and the nearest $10 at $1,000 or more. Never cents. Views are shown to 2 significant figures, hours to the nearest half hour, and chart axes in compact form (A$25K).
25. **Currency prefixes are `A$` and `US$`,** never a bare `$`, because an AUD reader could take a bare `$` as AUD.
26. **The niche RPM hint shows the low–high range** ("Usually A$6–18") in the selected currency, rounded to whole dollars.
27. **The chart uses one y-axis** for both the monthly bars and the running-total line. Two axes would make small monthly numbers look as big as the total. The monthly bars look small next to the line; that's the honest picture.
28. **The "Building / not yet monetized" label** is drawn inside the shaded band only when it fits. It always appears in the legend.
29. **The PNG is drawn natively on a canvas** from the same chart geometry as the SVG, rather than by converting the SVG to an image, which some browsers (Safari) block when exporting a canvas. The PNG carries the demo-data banner while `isPlaceholder` is true, plus the full disclaimer.
30. **Yes/no fields can't show a [TODO] chip** (`preMonetizedChannel`, `cmsCutAfterProgram`). Until they're confirmed, only the demo banner protects them.
31. **"Also included" list** (weekly 1-on-1 call, DMs with Blake, weekly action plan, community, CMS) is taken from the brief's description of the program and kept in CONFIG for the team to confirm.
32. **The closer's name ("Landon")** is in CONFIG (`closerName`), not hard-coded.
33. **Short disclaimer** under the headline: "Estimate, not a guarantee. After the CMS cut, before tax."
34. **Banned words** (guaranteed, passive, easy, risk-free) are checked by a test across the whole page, and by `validateConfig` across CONFIG text. The guarantee text is still printed word for word. If the legal wording itself uses a banned word, the page shows a config warning instead of changing the text.
35. **Theme:** superseded by #42.
