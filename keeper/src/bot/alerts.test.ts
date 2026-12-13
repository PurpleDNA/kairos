import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluate, emptyState, digestDue, basketDiff, RULES, type RadarRowLite } from "./alerts.ts";

const H = 3600_000;
const row = (o: Partial<RadarRowLite> & { c24?: number | null; c7?: number | null } = {}): RadarRowLite => ({
  slug: "ai",
  name: "AI",
  category: "artificial-intelligence",
  index: 1000,
  fundingRateHourly: 0,
  breadth: { up: 5, total: 10 },
  contributions: [{ symbol: "TAO", pts: 0.01 }],
  driverShare: 0.3,
  ...o,
  change: { "24h": o.c24 === undefined ? 0.01 : o.c24, "7d": o.c7 === undefined ? 0.02 : o.c7, "30d": null },
});

/** Run several polls in sequence, collecting alerts. */
function run(polls: RadarRowLite[][], start = 0, step = 120_000) {
  let s = emptyState();
  const out = polls.map((rows, i) => {
    const r = evaluate(s, rows, start + i * step);
    s = r.state;
    return r.alerts;
  });
  return { out, s };
}

test("rotation: first sight is silent; a new corner must hold for two polls", () => {
  const { out } = run([
    [row({ c24: 0.01, c7: 0.02 })], // leading (learned)
    [row({ c24: -0.02, c7: 0.02 })], // cooling, 1st
    [row({ c24: -0.02, c7: 0.02 })], // cooling, confirmed
    [row({ c24: -0.02, c7: 0.02 })],
  ]);
  assert.deepEqual(out.map((a) => a.filter((x) => x.kind === "rotation").length), [0, 0, 1, 0]);
  const a = out[2].find((x) => x.kind === "rotation");
  assert.ok(a && a.kind === "rotation" && a.from === "leading" && a.to === "cooling");
});

test("rotation: a one-poll blip and moves inside the deadband never fire", () => {
  const { out } = run([
    [row({ c24: 0.01, c7: 0.02 })],
    [row({ c24: -0.02, c7: 0.02 })], // blip
    [row({ c24: 0.01, c7: 0.02 })], // back
    [row({ c24: -0.004, c7: 0.02 })], // inside ±0.5%: stays positive
    [row({ c24: -0.004, c7: 0.02 })],
  ]);
  assert.equal(out.flat().filter((x) => x.kind === "rotation").length, 0);
});

test("rotation: cooldown suppresses a quick flip back", () => {
  const { out } = run([
    [row({ c24: 0.01, c7: 0.02 })],
    [row({ c24: -0.02, c7: 0.02 })],
    [row({ c24: -0.02, c7: 0.02 })], // fires
    [row({ c24: 0.02, c7: 0.02 })],
    [row({ c24: 0.02, c7: 0.02 })], // confirmed back, but within 6h
  ]);
  assert.equal(out.flat().filter((x) => x.kind === "rotation").length, 1);
});

test("move: fires once per band, escalates, re-arms after fading", () => {
  const { out } = run(
    [
      [row({ c24: 0.03 })],
      [row({ c24: 0.06 })], // +5% band → fire
      [row({ c24: 0.07 })], // same band
      [row({ c24: 0.11 })], // +10% band → fire
      [row({ c24: 0.02 })], // fades below 3% → re-arm
      [row({ c24: -0.055 })], // −5% band → fire
    ],
    0,
    4 * H, // past the 3h cooldown each poll
  );
  assert.deepEqual(out.map((a) => a.filter((x) => x.kind === "move").length), [0, 1, 0, 1, 0, 1]);
});

test("move: long-tail markets use the 8% threshold", () => {
  const lt = { category: "onchain:solana:ai-agents" };
  const { out } = run([[row({ ...lt, c24: 0.07 })], [row({ ...lt, c24: 0.09 })]]);
  assert.deepEqual(out.map((a) => a.length), [0, 1]);
  const a = out[1][0];
  assert.ok(a.kind === "move" && a.threshold === RULES.MOVE_LONG_TAIL);
});

test("move: flags a one-coin move only when the driver pushed the same way", () => {
  const one = run([[row({ c24: 0.06, driverShare: 0.85, contributions: [{ symbol: "MOG", pts: 0.05 }] })]]).out[0][0];
  assert.ok(one.kind === "move" && one.oneCoin?.symbol === "MOG");
  const against = run([[row({ c24: 0.06, driverShare: 0.85, contributions: [{ symbol: "MOG", pts: -0.05 }] })]]).out[0][0];
  assert.ok(against.kind === "move" && against.oneCoin === null);
  const broad = run([[row({ c24: 0.06, driverShare: 0.3 })]]).out[0][0];
  assert.ok(broad.kind === "move" && broad.oneCoin === null);
});

test("funding: fires on a payer flip, ignores near-zero rates", () => {
  const { out } = run([
    [row({ fundingRateHourly: 0.0002 })], // longs pay (learned)
    [row({ fundingRateHourly: 0.00001 })], // ~0: ignored
    [row({ fundingRateHourly: -0.0003 })], // shorts pay → fire
  ]);
  assert.deepEqual(out.map((a) => a.length), [0, 0, 1]);
  const a = out[2][0];
  assert.ok(a.kind === "funding" && a.payer === "shorts");
});

test("digest: once per UTC day, from 09:00", () => {
  const s = emptyState();
  assert.equal(digestDue(s, Date.UTC(2026, 11, 14, 8, 59)), false);
  assert.equal(digestDue(s, Date.UTC(2026, 11, 14, 9, 0)), true);
  s.digestDay = "2026-12-14";
  assert.equal(digestDue(s, Date.UTC(2026, 11, 14, 22, 0)), false);
  assert.equal(digestDue(s, Date.UTC(2026, 11, 15, 9, 5)), true);
});

test("basketDiff", () => {
  assert.deepEqual(basketDiff(["A", "B", "C"], ["B", "C", "D"]), { added: ["D"], removed: ["A"] });
});
