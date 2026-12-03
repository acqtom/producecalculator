// Run: node calc.test.mjs   (Node 18+, no dependencies)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as calc from "./calc.mjs";
import { calcBlock } from "./sync-calc.mjs";

const {
  parseParams, serializeParams, project, diyProject, compare, paybackMonth, roundMoney, formatMoney,
  fromUsd, toUsd, defaultNicheId, programMonths, diyToolsUsdPerMonth, validateConfig, SCENARIOS, effectiveHourly,
  formatViews, uploadsLabel, monetizedFraction, monetizedMonth, viewsPerVideo, answeredFromParams, WEEKS_PER_MONTH,
} = calc;
const W = WEEKS_PER_MONTH;

const read = (f) => readFileSync(fileURLToPath(new URL(f, import.meta.url)), "utf8");
const HTML = read("./index.html");

// The real CONFIG, taken straight from index.html so the tests check what ships.
function loadConfig() {
  const a = HTML.indexOf("const CONFIG = {");
  const b = HTML.indexOf("/* ===== END CONFIG ===== */");
  assert.ok(a > 0 && b > a, "CONFIG block not found in index.html");
  return new Function(HTML.slice(a, b) + "\nreturn CONFIG;")();
}
const CONFIG = loadConfig();
const clone = (o) => structuredClone(o);

// A small fixture with round numbers, so expected values can be worked out by hand.
function fixture(over = {}) {
  const c = clone(CONFIG);
  c.program = Object.assign(c.program, { priceUsd: 1000, lengthDays: 90, cmsCutPct: 10, cmsCutAfterProgram: true, preMonetizedChannel: false, produceUsdPerMonthAfterProgram: null }, over.program);
  c.niches = [{ id: "n", label: "N", rpm: { low: 1, typical: 2, high: 4 } }];
  const flat = (v) => Array(12).fill(v);
  c.ramp = {
    baselineUploadsPerWeek: 2,
    scenarios: {
      // Whole-month monetization points keep the hand-worked numbers simple.
      conservative: { monetizedAfterWeeks: 3 * W, monthlyViews: flat(10000) },
      typical: { monetizedAfterWeeks: 2 * W, monthlyViews: flat(10000) },
      strong: { monetizedAfterWeeks: 1 * W, monthlyViews: flat(20000) },
    },
  };
  c.diy.tools = [{ label: "a", usdPerMonth: 10 }, { label: "b", usdPerMonth: 15.5 }];
  c.diy.monetizationDelayMonths = 2;
  return c;
}
const inp = (o = {}) => Object.assign({ niche: "n", upw: 2, scenario: "typical", rpm: null, mh: null, delay: null }, o);

test("index.html carries an exact copy of calc.mjs", () => {
  assert.equal(calcBlock(HTML), calcBlock(read("./calc.mjs")), "Run `node sync-calc.mjs` to copy calc.mjs into index.html");
});

test("the shipped CONFIG passes validation, and validation catches bad edits", () => {
  assert.deepEqual(validateConfig(CONFIG), []);
  const bad = clone(CONFIG);
  bad.ramp.scenarios.typical.monthlyViews[5] = 1e9; // above strong
  bad.niches[0].rpm.low = 99;
  bad.program.guaranteeText = "Guaranteed results";
  const errs = validateConfig(bad);
  assert.ok(errs.some((e) => /Month 6/.test(e)));
  assert.ok(errs.some((e) => /RPM/.test(e)));
  assert.ok(errs.some((e) => /compliance rules ban/.test(e)));
  const short = clone(CONFIG);
  short.ramp.scenarios.strong.monthlyViews.pop();
  assert.ok(validateConfig(short).some((e) => /12 numbers/.test(e)));
  const slow = clone(CONFIG);
  slow.ramp.scenarios.strong.monetizedAfterWeeks = 10; // strong slower than typical
  assert.ok(validateConfig(slow).some((e) => /monetizedAfterWeeks/.test(e)));
});

test("zero revenue before monetization, and only part of the month it happens in", () => {
  const p = project(fixture(), inp());
  assert.deepEqual(p.months.slice(0, 2).map((m) => m.grossUsd), [0, 0]);
  assert.equal(p.months[2].grossUsd, 20); // 10,000 views / 1000 * $2
  assert.equal(p.firstRevenueMonth, 3);
  // Monetized after 2 weeks: month 1 earns for the rest of the month only
  assert.ok(Math.abs(monetizedFraction(1, 2) - (W - 2) / W) < 1e-12);
  assert.equal(monetizedFraction(2, 2), 1);
  assert.equal(monetizedFraction(1, 0), 1);
  assert.equal(monetizedFraction(1, 52), 0);
  assert.equal(monetizedMonth(2), 1);
  assert.equal(monetizedMonth(5), 2);
  assert.equal(monetizedMonth(60), null);
  const cfg = fixture();
  cfg.ramp.scenarios.typical.monetizedAfterWeeks = 2;
  const q = project(cfg, inp());
  assert.ok(Math.abs(q.months[0].grossUsd - 20 * (W - 2) / W) < 1e-9);
  assert.equal(q.months[1].grossUsd, 20);
  for (const s of SCENARIOS)
    for (const n of CONFIG.niches) {
      const r = project(CONFIG, inp({ niche: n.id, scenario: s, upw: 3.5 }));
      for (const m of r.months) {
        const expect = (m.views / 1000) * m.rpm * monetizedFraction(m.m, CONFIG.ramp.scenarios[s].monetizedAfterWeeks);
        assert.ok(Math.abs(m.grossUsd - expect) < 1e-9, `${n.id} ${s} m${m.m}`);
      }
    }
});

test("views per video: total views / videos uploaded, the same at any cadence", () => {
  const cfg = fixture(); // baseline 2 uploads a week, typical 10,000 views every month
  assert.ok(Math.abs(viewsPerVideo(cfg, "typical", 12) - 120000 / (2 * W * 12)) < 1e-9);
  const a = project(cfg, inp({ upw: 1 })), b = project(cfg, inp({ upw: 6 }));
  assert.equal(a.viewsPerVideo12, b.viewsPerVideo12);
  assert.ok(Math.abs(b.months[11].cumulativeViews / (6 * W * 12) - b.viewsPerVideo12) < 1e-9);
});

test("a pre-monetized channel earns from month 1", () => {
  const p = project(fixture({ program: { preMonetizedChannel: true } }), inp());
  assert.equal(p.months[0].grossUsd, 20);
  assert.equal(p.monetizedAfterWeeks, 0);
});

test("CMS cut is applied, and continues or stops after the program per CONFIG", () => {
  const on = project(fixture(), inp());
  for (const m of on.months) {
    assert.equal(m.cmsUsd, m.grossUsd * 0.1);
    assert.equal(m.netUsd, m.grossUsd - m.cmsUsd);
  }
  const off = project(fixture({ program: { cmsCutAfterProgram: false } }), inp());
  assert.equal(off.programMonths, 3);
  assert.equal(off.months[2].cmsUsd, 2); // month 3 is still in the program
  assert.equal(off.months[3].cmsUsd, 0); // month 4 is after it
  assert.equal(off.months[3].netUsd, 20);
  const long = project(fixture({ program: { cmsCutAfterProgram: false, lengthDays: 180 } }), inp());
  assert.equal(long.months[5].cmsUsd, 2);
  assert.equal(long.months[6].cmsUsd, 0);
});

test("program length rounds up to whole months", () => {
  assert.equal(programMonths({ program: { lengthDays: 90 } }), 3);
  assert.equal(programMonths({ program: { lengthDays: 180 } }), 6);
  assert.equal(programMonths({ program: { lengthDays: 100 } }), 4);
});

test("Produce cost after the program comes off net, only after the program", () => {
  const p = project(fixture({ program: { produceUsdPerMonthAfterProgram: 5 } }), inp());
  assert.equal(p.months[2].produceUsd, 0);
  assert.equal(p.months[3].produceUsd, 5);
  assert.equal(p.months[3].netUsd, 20 - 2 - 5);
});

test("doubling uploads per week doubles views (linear scaling)", () => {
  for (const s of SCENARIOS) {
    const a = project(CONFIG, inp({ niche: "mid", scenario: s, upw: 1.5 }));
    const b = project(CONFIG, inp({ niche: "mid", scenario: s, upw: 3 }));
    const c = project(CONFIG, inp({ niche: "mid", scenario: s, upw: 3.5 }));
    const d = project(CONFIG, inp({ niche: "mid", scenario: s, upw: 7 }));
    a.months.forEach((m, i) => assert.ok(Math.abs(b.months[i].views - 2 * m.views) < 1e-9));
    c.months.forEach((m, i) => {
      assert.equal(d.months[i].views, 2 * m.views);
      assert.equal(m.views, CONFIG.ramp.scenarios[s].monthlyViews[i]); // 3.5 is the baseline
    });
  }
});

test("conservative <= typical <= strong for every month and every niche", () => {
  for (const n of CONFIG.niches)
    for (const upw of [1, 3.5, 7]) {
      const [c, t, s] = SCENARIOS.map((sc) => project(CONFIG, inp({ niche: n.id, scenario: sc, upw })));
      for (let i = 0; i < 12; i++) {
        for (const k of ["views", "grossUsd", "netUsd", "cumulativeNetUsd"]) {
          assert.ok(c.months[i][k] <= t.months[i][k], `${n.id} m${i + 1} ${k} conservative > typical`);
          assert.ok(t.months[i][k] <= s.months[i][k], `${n.id} m${i + 1} ${k} typical > strong`);
        }
      }
    }
});

test("paybackMonth: null when never reached, exact boundary counts", () => {
  assert.equal(paybackMonth([100, 200, 300], 1000), null);
  assert.equal(paybackMonth([100, 999.99, 1000], 1000), 3);
  assert.equal(paybackMonth([1000, 2000], 1000), 1);
  assert.equal(paybackMonth([], 1), null);
  // In the model: net is $18/month from month 3, so the running total is 18 * (m - 2).
  const p = project(fixture({ program: { priceUsd: 18 * 5 } }), inp());
  assert.equal(p.months[6].cumulativeNetUsd, 90);
  assert.equal(p.paybackMonth, 7);
  assert.equal(project(fixture({ program: { priceUsd: 18 * 5 + 0.01 } }), inp()).paybackMonth, 8);
  assert.equal(project(fixture({ program: { priceUsd: 1e9 } }), inp()).paybackMonth, null);
});

test("DIY: revenue shifted by the delay, no CMS cut, tool costs summed every month", () => {
  const cfg = fixture();
  const prog = project(cfg, inp());
  const diy = diyProject(cfg, inp());
  assert.equal(diyToolsUsdPerMonth(cfg), 25.5);
  assert.equal(diy.delay, 2);
  for (const m of diy.months) {
    const src = m.m - 2;
    const expected = src >= 1 ? prog.months[src - 1].grossUsd : 0;
    assert.equal(m.revenueUsd, expected, `month ${m.m}`);
    assert.equal(m.toolsUsd, 25.5);
    assert.equal(m.netUsd, expected - 25.5);
  }
  assert.equal(diy.firstRevenueMonth, 5);
  assert.equal(diy.month12.cumulativeNetUsd, 20 * 8 - 25.5 * 12);
  // Delay override and zero delay
  assert.equal(diyProject(cfg, inp({ delay: 0 })).firstRevenueMonth, 3);
  // A pre-monetized channel is a program benefit, not something you get alone
  const pre = fixture({ program: { preMonetizedChannel: true } });
  assert.equal(diyProject(pre, inp({ delay: 0 })).months[0].revenueUsd, 0);
});

test("DIY hours and the over-40-hours flag", () => {
  const cfg = fixture();
  const d = diyProject(cfg, inp({ upw: 3.5, mh: 12 }));
  assert.equal(d.hoursPerWeek, 3.5 * 12 + cfg.time.extraHoursPerWeek);
  const p = project(cfg, inp({ upw: 3.5 }));
  assert.equal(p.hoursPerWeek, (3.5 * cfg.time.produceMinutesPerVideo) / 60 + cfg.time.extraHoursPerWeek);
  assert.equal(compare(cfg, p, d, 0).overFullTime, true);
  assert.equal(compare(cfg, p, diyProject(cfg, inp({ upw: 1, mh: 6 })), 0).overFullTime, false);
});

test("compare is honest: DIY can come out ahead on dollars, and time value can flip it", () => {
  const cfg = fixture({ program: { priceUsd: 5000 } });
  const p = project(cfg, inp());
  const d = diyProject(cfg, inp());
  const c = compare(cfg, p, d, 0);
  assert.equal(c.diyAheadOnDollars, true);
  assert.equal(c.programPosUsd, p.month12.cumulativeNetUsd - 5000);
  assert.equal(c.withTime, null);
  const t = compare(cfg, p, d, 50);
  assert.equal(t.withTime.diyAhead, false);
  assert.ok(Math.abs(t.withTime.diyTimeUsdPerMonth - d.hoursPerWeek * 4.33 * 50) < 1e-9);
});

test("effective hourly rate", () => {
  assert.equal(effectiveHourly(433, 1), 100);
  assert.equal(effectiveHourly(100, 0), null);
  const p = project(fixture(), inp());
  assert.ok(Math.abs(p.hourlyUsd12 - 18 / (p.hoursPerWeek * 4.33)) < 1e-9);
  // No revenue in month 12 means no hourly rate
  const z = fixture();
  z.ramp.scenarios.typical.monetizedAfterWeeks = 52;
  assert.equal(project(z, inp()).hourlyUsd12, null);
});

test("URL parameters: defaults, fallbacks and clamping", () => {
  const def = parseParams("", CONFIG);
  assert.deepEqual(def, { niche: defaultNicheId(CONFIG), upw: 3.5, scenario: "typical", cur: "AUD", name: "", rpm: null, rate: null, mh: null, delay: null });
  assert.equal(defaultNicheId(CONFIG), "mid"); // middle typical RPM
  assert.equal(parseParams("?niche=nope", CONFIG).niche, "mid");
  assert.equal(parseParams("?niche=high", CONFIG).niche, "high");
  assert.equal(parseParams("?upw=12", CONFIG).upw, 7);
  assert.equal(parseParams("?upw=0", CONFIG).upw, 1);
  assert.equal(parseParams("?upw=-3", CONFIG).upw, 1);
  assert.equal(parseParams("?upw=abc", CONFIG).upw, 3.5);
  assert.equal(parseParams("?upw=2.3", CONFIG).upw, 2.5);
  assert.equal(parseParams("?scenario=STRONG", CONFIG).scenario, "typical");
  assert.equal(parseParams("?scenario=amazing", CONFIG).scenario, "typical");
  assert.equal(parseParams("?cur=usd", CONFIG).cur, "USD");
  assert.equal(parseParams("?cur=EUR", CONFIG).cur, "AUD");
  assert.equal(parseParams("?name=%3Cb%3EJacob%3C/b%3E", CONFIG).name, "bJacob/b");
  assert.equal(parseParams("?name=" + "x".repeat(80), CONFIG).name.length, 40);
  assert.equal(parseParams("?rpm=0", CONFIG).rpm, null);
  assert.equal(parseParams("?rpm=9.5", CONFIG).rpm, 9.5);
  assert.equal(parseParams("?delay=30", CONFIG).delay, 11);
  assert.equal(parseParams("?mh=100", CONFIG).mh, 60);
  assert.equal(parseParams("?rate=-5", CONFIG).rate, null);
});

test("which quiz questions a link already answers", () => {
  assert.deepEqual(answeredFromParams("", CONFIG), { niche: false, upw: false, scenario: false, cur: false });
  assert.deepEqual(answeredFromParams("?niche=high&upw=5&scenario=strong&cur=usd", CONFIG), { niche: true, upw: true, scenario: true, cur: true });
  assert.deepEqual(answeredFromParams("?niche=nope&upw=abc&scenario=wow&cur=EUR&name=Jacob", CONFIG), { niche: false, upw: false, scenario: false, cur: false });
});

test("URL parameters round-trip exactly", () => {
  const s = parseParams("?niche=low&upw=5&scenario=conservative&cur=USD&name=Jacob&rpm=6&rate=35&mh=10&delay=2", CONFIG);
  assert.deepEqual(parseParams("?" + serializeParams(s), CONFIG), s);
  const d = parseParams("", CONFIG);
  assert.equal(serializeParams(d), "niche=mid&upw=3.5&scenario=typical&cur=AUD");
});

test("currency conversion and rounding rules", () => {
  assert.equal(fromUsd(100, "USD", CONFIG), 100);
  assert.equal(fromUsd(100, "AUD", CONFIG), 100 * CONFIG.currency.audPerUsd);
  assert.ok(Math.abs(toUsd(fromUsd(123, "AUD", CONFIG), "AUD", CONFIG) - 123) < 1e-9);
  assert.equal(roundMoney(0.4), 0);
  assert.equal(roundMoney(12.5), 13);
  assert.equal(roundMoney(999.4), 999);
  assert.equal(roundMoney(999.6), 1000);
  assert.equal(roundMoney(1234), 1230);
  assert.equal(roundMoney(1235), 1240);
  assert.equal(roundMoney(-1234), -1230);
  const cfg = Object.assign(clone(CONFIG), { currency: { base: "USD", display: ["AUD", "USD"], audPerUsd: 1.5 } });
  assert.equal(formatMoney(1000, "AUD", cfg), "A$1,500");
  assert.equal(formatMoney(12.6, "USD", cfg), "US$13");
  assert.equal(formatMoney(8333.33, "USD", cfg), "US$8,330");
  assert.equal(formatMoney(-50, "USD", cfg), "−US$50");
  for (let i = 0; i < 500; i++) {
    const s = formatMoney(Math.random() * 1e6, i % 2 ? "AUD" : "USD", CONFIG);
    assert.ok(!s.includes("."), "no cents: " + s);
    const n = Number(s.replace(/[^0-9]/g, ""));
    if (n >= 1000) assert.equal(n % 10, 0, "nearest $10 above $1,000: " + s);
  }
});

test("display helpers", () => {
  assert.equal(formatViews(1840000), "1.8M");
  assert.equal(formatViews(18400), "18K");
  assert.equal(formatViews(0), "0");
  assert.equal(uploadsLabel(3.5), "every second day");
  assert.equal(uploadsLabel(5), "5 a week");
});

test("compliance: no banned words in the page, default scenario is never strong", () => {
  const page = HTML.split("\n").filter((l) => !l.startsWith("const BANNED_WORDS")).join("\n");
  const m = page.match(/\b(guaranteed|passive|easy|risk-free)\b/gi);
  assert.equal(m, null, "banned words found: " + m);
  assert.equal(parseParams("", CONFIG).scenario, "typical");
  assert.ok(HTML.includes("Estimate, not a guarantee"));
  assert.ok(HTML.includes("Demo data: not real student figures"));
});
