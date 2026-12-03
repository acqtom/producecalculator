// calc.mjs: the calculator's pure functions (no DOM, no globals, no I/O).
//
// index.html carries an exact copy of everything between the BEGIN/END CALC markers,
// because browsers refuse ES-module imports from file:// pages. After editing this file run
//   node sync-calc.mjs
// to copy it into index.html. calc.test.mjs fails if the two copies ever differ.

// ===== BEGIN CALC =====
const SCENARIOS = ["conservative", "typical", "strong"];
const SCENARIO_RPM_KEY = { conservative: "low", typical: "typical", strong: "high" };
const UPW_MIN = 1;
const UPW_MAX = 7;
const UPW_STEP = 0.5;
const WEEKS_PER_MONTH = 4.33;
const MONTHS = 12;

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

// Niche with the middle typical RPM. With an even count, take the lower of the two middles
// (the more conservative default). Ties keep CONFIG order.
function defaultNicheId(config) {
  const sorted = config.niches
    .map((n, i) => ({ id: n.id, rpm: n.rpm.typical, i }))
    .sort((a, b) => a.rpm - b.rpm || a.i - b.i);
  return sorted[Math.floor((sorted.length - 1) / 2)].id;
}

function defaultUploadsPerWeek(config) {
  return clamp(config.ramp.baselineUploadsPerWeek, UPW_MIN, UPW_MAX);
}

// Read the query string into a complete, valid state. Anything invalid falls back to its default.
function parseParams(search, config) {
  const p = new URLSearchParams(search || "");
  const num = (k) => {
    const raw = p.get(k);
    if (raw === null || raw.trim() === "") return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  };
  const ids = config.niches.map((n) => n.id);
  const niche = ids.includes(p.get("niche")) ? p.get("niche") : defaultNicheId(config);

  let upw = num("upw");
  upw = upw === null ? defaultUploadsPerWeek(config) : clamp(Math.round(upw / UPW_STEP) * UPW_STEP, UPW_MIN, UPW_MAX);

  const scenario = SCENARIOS.includes(p.get("scenario")) ? p.get("scenario") : "typical";

  const curRaw = (p.get("cur") || "").toUpperCase();
  const cur = config.currency.display.includes(curRaw) ? curRaw : config.currency.display[0];

  const name = (p.get("name") || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 40);

  const rpm = num("rpm");
  const rate = num("rate");
  const mh = num("mh");
  const delay = num("delay");
  return {
    niche,
    upw,
    scenario,
    cur,
    name,
    rpm: rpm !== null && rpm > 0 && rpm <= 200 ? rpm : null,
    rate: rate !== null && rate > 0 && rate <= 1000 ? rate : null,
    mh: mh !== null && mh > 0 ? clamp(mh, 0.5, 60) : null,
    delay: delay !== null && delay >= 0 ? clamp(Math.round(delay), 0, 11) : null,
  };
}

// Which quiz questions the link already answers (a key counts only if present and valid).
function answeredFromParams(search, config) {
  const p = new URLSearchParams(search || "");
  const n = Number(p.get("upw"));
  return {
    niche: config.niches.some((x) => x.id === p.get("niche")),
    upw: p.get("upw") !== null && p.get("upw").trim() !== "" && Number.isFinite(n),
    scenario: SCENARIOS.includes(p.get("scenario")),
    cur: config.currency.display.includes((p.get("cur") || "").toUpperCase()),
  };
}

// State back to a query string (no leading "?"). Optional fields only appear when set.
function serializeParams(state) {
  const p = new URLSearchParams();
  p.set("niche", state.niche);
  p.set("upw", String(state.upw));
  p.set("scenario", state.scenario);
  p.set("cur", state.cur);
  if (state.name) p.set("name", state.name);
  for (const k of ["rpm", "rate", "mh", "delay"]) if (state[k] !== null && state[k] !== undefined) p.set(k, String(state[k]));
  return p.toString();
}

// Program length in whole months (90 days -> 3, 180 days -> 6).
function programMonths(config) {
  return Math.ceil(config.program.lengthDays / 30);
}

function findNiche(config, nicheId) {
  return config.niches.find((n) => n.id === nicheId) || config.niches.find((n) => n.id === defaultNicheId(config));
}

// USD per 1,000 views. Conservative uses the niche's low RPM, typical its typical, strong its high.
function rpmFor(config, nicheId, scenario, overrideRpm) {
  if (overrideRpm !== null && overrideRpm !== undefined && overrideRpm > 0) return overrideRpm;
  return findNiche(config, nicheId).rpm[SCENARIO_RPM_KEY[scenario]];
}

function uploadScale(config, upw) {
  return upw / config.ramp.baselineUploadsPerWeek;
}

function produceHoursPerWeek(config, upw) {
  return (upw * config.time.produceMinutesPerVideo) / 60;
}

// Total weekly hours with the program: Produce time plus the fixed weekly extras.
function programHoursPerWeek(config, upw) {
  return produceHoursPerWeek(config, upw) + (config.time.extraHoursPerWeek || 0);
}

function manualHoursPerWeek(config, upw, manualHoursPerVideo) {
  return upw * manualHoursPerVideo + (config.time.extraHoursPerWeek || 0);
}

// First month (1-based) whose cumulative total reaches the cost, or null.
function paybackMonth(cumulative, cost) {
  for (let i = 0; i < cumulative.length; i++) if (cumulative[i] >= cost) return i + 1;
  return null;
}

function effectiveHourly(netUsd, hoursPerWeek) {
  if (!(hoursPerWeek > 0)) return null;
  return netUsd / (hoursPerWeek * WEEKS_PER_MONTH);
}

// Share of month m (1-based) that falls after monetization, which happens `weeks` weeks after
// the first upload. 0 = not monetized at all that month, 1 = monetized the whole month.
function monetizedFraction(m, weeks) {
  return clamp(m - weeks / WEEKS_PER_MONTH, 0, 1);
}

// The month (1-based) in which monetization lands, or null if after month 12.
function monetizedMonth(weeks) {
  const m = Math.floor(weeks / WEEKS_PER_MONTH) + 1;
  return m <= MONTHS ? m : null;
}

// Average views per video so far: total views to date / videos uploaded to date.
// Views scale linearly with uploads, so this doesn't depend on upload cadence.
function viewsPerVideo(config, scenario, month) {
  const v = config.ramp.scenarios[scenario].monthlyViews.slice(0, month).reduce((s, x) => s + x, 0);
  return v / (config.ramp.baselineUploadsPerWeek * WEEKS_PER_MONTH * month);
}

// The program projection, months 1..12, all money in USD.
// inp: { niche, upw, scenario, rpm (override or null) }
function project(config, inp) {
  const sc = config.ramp.scenarios[inp.scenario];
  const scale = uploadScale(config, inp.upw);
  const rpm = rpmFor(config, inp.niche, inp.scenario, inp.rpm);
  const pm = programMonths(config);
  const pre = config.program.preMonetizedChannel === true;
  const weeks = pre ? 0 : sc.monetizedAfterWeeks;
  const cmsPct = config.program.cmsCutPct;
  const produceAfter = Number(config.program.produceUsdPerMonthAfterProgram) || 0;
  const months = [];
  let cum = 0;
  let cumViews = 0;
  for (let m = 1; m <= MONTHS; m++) {
    const views = (sc.monthlyViews[m - 1] || 0) * scale;
    cumViews += views;
    const fraction = monetizedFraction(m, weeks);
    const grossUsd = (views / 1000) * rpm * fraction;
    const cmsApplies = config.program.cmsCutAfterProgram === true || m <= pm;
    const cmsUsd = cmsApplies ? (grossUsd * cmsPct) / 100 : 0;
    const produceUsd = m > pm ? produceAfter : 0;
    const netUsd = grossUsd - cmsUsd - produceUsd;
    cum += netUsd;
    months.push({ m, views, rpm, monetized: fraction > 0, monetizedFraction: fraction, grossUsd, cmsUsd, produceUsd, netUsd, cumulativeNetUsd: cum, cumulativeViews: cumViews });
  }
  const first = months.find((x) => x.grossUsd > 0);
  const hoursPerWeek = programHoursPerWeek(config, inp.upw);
  const last = months[MONTHS - 1];
  return {
    months,
    rpm,
    scale,
    programMonths: pm,
    monetizedAfterWeeks: weeks,
    monetizedMonth: monetizedMonth(weeks),
    viewsPerVideo12: viewsPerVideo(config, inp.scenario, MONTHS),
    firstRevenueMonth: first ? first.m : null,
    paybackMonth: paybackMonth(months.map((x) => x.cumulativeNetUsd), config.program.priceUsd),
    hoursPerWeek,
    month12: last,
    hourlyUsd12: last.grossUsd > 0 ? effectiveHourly(last.netUsd, hoursPerWeek) : null,
  };
}

function diyToolsUsdPerMonth(config) {
  return config.diy.tools.reduce((s, t) => s + t.usdPerMonth, 0);
}

// Going alone: the same ramp and RPM, shifted `delay` months later, no CMS cut,
// no pre-monetized channel, and the DIY tool bill every month.
// inp: { niche, upw, scenario, rpm, mh (manual hours per video), delay }
function diyProject(config, inp) {
  const sc = config.ramp.scenarios[inp.scenario];
  const scale = uploadScale(config, inp.upw);
  const rpm = rpmFor(config, inp.niche, inp.scenario, inp.rpm);
  const delay = inp.delay === null || inp.delay === undefined ? config.diy.monetizationDelayMonths : inp.delay;
  const mh = inp.mh === null || inp.mh === undefined ? config.time.manualHoursPerVideo.typical : inp.mh;
  const toolsUsd = diyToolsUsdPerMonth(config);
  const months = [];
  let cum = 0;
  for (let m = 1; m <= MONTHS; m++) {
    const src = m - delay;
    const views = src >= 1 ? (sc.monthlyViews[src - 1] || 0) * scale : 0;
    const revenueUsd = src >= 1 ? (views / 1000) * rpm * monetizedFraction(src, sc.monetizedAfterWeeks) : 0;
    const netUsd = revenueUsd - toolsUsd;
    cum += netUsd;
    months.push({ m, views, revenueUsd, toolsUsd, netUsd, cumulativeNetUsd: cum });
  }
  const first = months.find((x) => x.revenueUsd > 0);
  return {
    months,
    delay,
    manualHoursPerVideo: mh,
    toolsUsd,
    hoursPerWeek: manualHoursPerWeek(config, inp.upw, mh),
    firstRevenueMonth: first ? first.m : null,
    month12: months[MONTHS - 1],
  };
}

// Twelve-month positions for the side-by-side. rateUsd (value of an hour, USD) is optional.
function compare(config, prog, diy, rateUsd) {
  const programPosUsd = prog.month12.cumulativeNetUsd - config.program.priceUsd;
  const diyPosUsd = diy.month12.cumulativeNetUsd;
  const out = {
    programPosUsd,
    diyPosUsd,
    diyAheadOnDollars: diyPosUsd > programPosUsd,
    dollarGapUsd: Math.abs(diyPosUsd - programPosUsd),
    hoursSavedPerWeek: diy.hoursPerWeek - prog.hoursPerWeek,
    overFullTime: diy.hoursPerWeek > 40,
    withTime: null,
  };
  if (rateUsd > 0) {
    const progTime = prog.hoursPerWeek * WEEKS_PER_MONTH * MONTHS * rateUsd;
    const diyTime = diy.hoursPerWeek * WEEKS_PER_MONTH * MONTHS * rateUsd;
    const p = programPosUsd - progTime;
    const d = diyPosUsd - diyTime;
    out.withTime = {
      programTimeUsdPerMonth: prog.hoursPerWeek * WEEKS_PER_MONTH * rateUsd,
      diyTimeUsdPerMonth: diy.hoursPerWeek * WEEKS_PER_MONTH * rateUsd,
      programPosUsd: p,
      diyPosUsd: d,
      diyAhead: d > p,
      gapUsd: Math.abs(d - p),
    };
  }
  return out;
}

// ---- Currency and display rounding ----

function fromUsd(usd, cur, config) {
  return cur === config.currency.base ? usd : usd * config.currency.audPerUsd;
}

function toUsd(amount, cur, config) {
  return cur === config.currency.base ? amount : amount / config.currency.audPerUsd;
}

// Whole dollars; anything of $1,000 or more to the nearest $10. Never cents.
function roundMoney(x) {
  const a = Math.abs(x);
  const r = a >= 1000 ? Math.round(a / 10) * 10 : Math.round(a);
  return r === 0 ? 0 : Math.sign(x) * r;
}

function currencyPrefix(cur) {
  return cur === "AUD" ? "A$" : cur === "USD" ? "US$" : cur + " ";
}

function formatMoney(usd, cur, config) {
  const v = roundMoney(fromUsd(usd, cur, config));
  return (v < 0 ? "−" : "") + currencyPrefix(cur) + Math.abs(v).toLocaleString("en-US");
}

// Compact money for chart axes: A$900, A$12K, A$1.2M.
function formatMoneyShort(usd, cur, config) {
  const v = fromUsd(usd, cur, config);
  const a = Math.abs(v);
  const sign = v < 0 ? "−" : "";
  const pre = currencyPrefix(cur);
  if (a >= 1e6) return sign + pre + +(a / 1e6).toFixed(1) + "M";
  if (a >= 1e3) return sign + pre + +(a / 1e3).toFixed(a >= 1e4 ? 0 : 1) + "K";
  return sign + pre + Math.round(a);
}

// Views to two significant figures: 18,400 -> "18K", 1,840,000 -> "1.8M".
function formatViews(v) {
  if (v <= 0) return "0";
  const r = Number(v.toPrecision(2));
  if (r >= 1e6) return +(r / 1e6).toFixed(1) + "M";
  if (r >= 1e3) return +(r / 1e3).toFixed(1) + "K";
  return String(r);
}

// Hours to the nearest half hour.
function formatHours(h) {
  return String(Math.round(h * 2) / 2);
}

function uploadsLabel(upw) {
  if (upw === 1) return "once a week";
  if (upw === 2) return "twice a week";
  if (upw === 3.5) return "every second day";
  if (upw === 7) return "every day";
  return upw + " a week";
}

// ---- CONFIG checks (shown on the page so a bad edit is noticed) ----

const BANNED_WORDS = /\b(guaranteed|passive|easy|risk-free)\b/i;

function validateConfig(config) {
  const errs = [];
  const sc = config.ramp && config.ramp.scenarios;
  if (!sc || !SCENARIOS.every((s) => sc[s])) errs.push("ramp.scenarios needs conservative, typical and strong.");
  else {
    for (const s of SCENARIOS) {
      const v = sc[s].monthlyViews;
      if (!Array.isArray(v) || v.length !== MONTHS || !v.every((x) => Number.isFinite(x) && x >= 0))
        errs.push(`ramp.scenarios.${s}.monthlyViews must be 12 numbers, 0 or more.`);
      if (!(sc[s].monetizedAfterWeeks >= 0 && sc[s].monetizedAfterWeeks <= 52))
        errs.push(`ramp.scenarios.${s}.monetizedAfterWeeks must be 0 to 52.`);
    }
    for (let i = 0; i < MONTHS && !errs.length; i++) {
      const c = sc.conservative.monthlyViews[i], t = sc.typical.monthlyViews[i], st = sc.strong.monthlyViews[i];
      if (!(c <= t && t <= st)) errs.push(`Month ${i + 1} views must be conservative ≤ typical ≤ strong.`);
    }
    if (!errs.length && !(sc.conservative.monetizedAfterWeeks >= sc.typical.monetizedAfterWeeks && sc.typical.monetizedAfterWeeks >= sc.strong.monetizedAfterWeeks))
      errs.push("monetizedAfterWeeks must be conservative ≥ typical ≥ strong (slower scenarios monetize later).");
  }
  if (!config.niches || !config.niches.length) errs.push("niches is empty.");
  const seen = new Set();
  for (const n of config.niches || []) {
    if (seen.has(n.id)) errs.push(`Duplicate niche id "${n.id}".`);
    seen.add(n.id);
    if (!(n.rpm && n.rpm.low > 0 && n.rpm.low <= n.rpm.typical && n.rpm.typical <= n.rpm.high))
      errs.push(`Niche "${n.id}" RPM must be 0 < low ≤ typical ≤ high.`);
  }
  if (!(config.ramp && config.ramp.baselineUploadsPerWeek > 0)) errs.push("ramp.baselineUploadsPerWeek must be above 0.");
  if (!(config.program.cmsCutPct >= 0 && config.program.cmsCutPct < 100)) errs.push("program.cmsCutPct must be 0 to 99.");
  if (!(config.program.priceUsd > 0)) errs.push("program.priceUsd must be above 0.");
  if (!(config.currency.audPerUsd > 0)) errs.push("currency.audPerUsd must be above 0.");
  for (const [k, v] of Object.entries(config.program)) {
    if (typeof v === "string" && BANNED_WORDS.test(v)) errs.push(`program.${k} uses a word the compliance rules ban (see BANNED_WORDS).`);
  }
  if (BANNED_WORDS.test(config.disclaimer)) errs.push("disclaimer uses a banned word.");
  return errs;
}

function isTodo(v) {
  return typeof v === "string" && /^\s*TODO/i.test(v);
}
// ===== END CALC =====

export {
  SCENARIOS, SCENARIO_RPM_KEY, UPW_MIN, UPW_MAX, UPW_STEP, WEEKS_PER_MONTH, MONTHS, BANNED_WORDS,
  clamp, defaultNicheId, defaultUploadsPerWeek, parseParams, serializeParams, programMonths, findNiche,
  rpmFor, uploadScale, produceHoursPerWeek, programHoursPerWeek, manualHoursPerWeek, paybackMonth,
  effectiveHourly, project, diyToolsUsdPerMonth, diyProject, compare, fromUsd, toUsd, roundMoney,
  currencyPrefix, formatMoney, formatMoneyShort, formatViews, formatHours, uploadsLabel, validateConfig, isTodo,
  monetizedFraction, monetizedMonth, viewsPerVideo, answeredFromParams,
};
