import { describe, expect, it } from "vitest";
import { completePaperSessions, replayPaperPlan } from "./paperReplay";
import { computePlan, type PlanInput } from "./planner";

const start = Date.parse("2026-11-27T03:45:00Z") / 1000;
const now = Date.parse("2026-11-28T04:00:00Z");
const input: PlanInput = {
  portfolioSize: 10_000, riskPct: 1, entry: 100, stopLoss: 95, targets: [110],
  side: "long", brokerageBps: 0, slippageBps: 0,
};
const session = () => Array.from({ length: 75 }, (_, index) => ({
  time: start + 300 * index, open: 97, high: 99, low: 96, close: 98, volume: 100,
}));

describe("historical paper replay", () => {
  it("keeps only complete ordered prior sessions and rejects duplicates and impossible candles", () => {
    const bars = session();
    expect(completePaperSessions([...bars].reverse(), now).get("2026-11-27")).toEqual(bars);
    expect(completePaperSessions(bars.slice(1), now).size).toBe(0);
    expect(completePaperSessions([...bars, bars[0]], now).size).toBe(0);
    expect(completePaperSessions(bars, now - 86_400_000).size).toBe(0);
    bars[10].low = 100;
    expect(completePaperSessions(bars, now).size).toBe(0);
  });

  it("allows today's complete session only after the exchange close", () => {
    const bars = session();
    const close = Date.parse("2026-11-27T10:00:00Z");
    expect(completePaperSessions(bars, close - 1).size).toBe(0);
    expect(completePaperSessions(bars, close).get("2026-11-27")).toEqual(bars);
  });

  it("takes an observable opening target before a later retracement", () => {
    const bars = session();
    bars[2] = { ...bars[2], high: 104 };
    bars[3] = { ...bars[3], open: 112, high: 115, low: 94, close: 99 };
    expect(replayPaperPlan(bars, input)).toMatchObject({ reason: "target", exitPrice: 110, netPnl: 200 });

    const short = { ...input, side: "short" as const, stopLoss: 105, targets: [90] };
    const shortBars = session().map((bar) => ({ ...bar, open: 103, high: 104, low: 101, close: 103 }));
    shortBars[2] = { ...shortBars[2], low: 99 };
    shortBars[3] = { ...shortBars[3], open: 88, high: 106, low: 86, close: 104 };
    expect(replayPaperPlan(shortBars, short)).toMatchObject({ reason: "target", exitPrice: 90, netPnl: 200 });
  });

  it("exits at the stop if both thresholds appear in the same later candle", () => {
    const bars = session();
    bars[2] = { ...bars[2], high: 104 };
    bars[3] = { ...bars[3], open: 104, high: 112, low: 94, close: 106 };
    expect(replayPaperPlan(bars, input)).toMatchObject({ status: "closed", reason: "stop", entryPrice: 100, exitPrice: 95, netPnl: -100 });
  });

  it("closes on the target or the last candle and skips an oversized gap", () => {
    const bars = session();
    expect(replayPaperPlan(bars, input)).toEqual({ status: "no_entry" });
    bars[2] = { ...bars[2], high: 104 };
    bars[3] = { ...bars[3], open: 101, high: 109, close: 105 };
    expect(replayPaperPlan(bars, input)).toMatchObject({ reason: "session_end" });
    bars[3].high = 112;
    expect(replayPaperPlan(bars, input)).toMatchObject({ reason: "target", netPnl: 200 });
    bars[2] = { ...bars[2], open: 103, high: 104 };
    expect(replayPaperPlan(bars, input)).toEqual({ status: "gap_blocked" });
  });

  it("does not turn a stop gap into a guaranteed stop price", () => {
    const bars = session();
    bars[2].high = 104;
    bars[3] = { ...bars[3], open: 92, low: 90, close: 92 };
    expect(replayPaperPlan(bars, input)).toMatchObject({ reason: "stop", exitPrice: 92, netPnl: -160 });
  });

  it("uses short targets and exits at the actual open when the price gaps above the stop", () => {
    const short = { ...input, side: "short" as const, stopLoss: 105, targets: [85, 90] };
    const bars = session().map((bar) => ({ ...bar, open: 103, high: 104, low: 101, close: 103 }));
    bars[2] = { ...bars[2], low: 99 };
    bars[3] = { ...bars[3], open: 98, high: 99, low: 89, close: 90 };
    expect(replayPaperPlan(bars, short)).toMatchObject({ reason: "target", entryPrice: 100, exitPrice: 90, netPnl: 200 });
    bars[3] = { ...bars[3], open: 108, high: 110, low: 89, close: 107 };
    expect(replayPaperPlan(bars, short)).toMatchObject({ reason: "stop", exitPrice: 108, netPnl: -160 });
    bars[2] = { ...bars[2], open: 90, low: 89 };
    expect(replayPaperPlan(bars, short)).toEqual({ status: "gap_blocked" });
  });
});

describe("trade planner sizing", () => {
  it("caps quantity using stop fees and avoids overspending cash on a tight stop", () => {
    const costs = { brokerageBps: 4, slippageBps: 10 };
    const sized = computePlan({ ...input, ...costs });
    expect(sized.quantity).toBe(18);
    expect(sized.maxLoss).toBeLessThanOrEqual(sized.rupeeRisk);
    const tight = computePlan({ ...input, ...costs, stopLoss: 99.99 });
    expect(tight.quantity).toBe(99);
    expect(tight.positionValue * 1.0014).toBeLessThanOrEqual(input.portfolioSize);
  });

  it("returns no size for a missing stop or invalid costs", () => {
    expect(computePlan({ ...input, stopLoss: 0 }).quantity).toBe(0);
    expect(computePlan({ ...input, brokerageBps: -1 }).quantity).toBe(0);
  });
});
