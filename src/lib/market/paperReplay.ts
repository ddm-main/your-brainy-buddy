import { computePlan, type PlanInput } from "./planner";
import type { CandleDto } from "./types";

const SESSION_START = 9 * 60 + 15;
const BARS_PER_SESSION = 75;
const IST_OFFSET = 330 * 60_000;
export const PAPER_REPLAY_MODEL = "nse-5m-3";

export function completePaperSessions(bars: CandleDto[], now = Date.now()) {

  const byDate = new Map<string, Map<number, CandleDto | null>>();
  for (const bar of bars) {
    if (typeof bar.time !== "number" || !Number.isSafeInteger(bar.time)) continue;
    const ist = new Date(bar.time * 1000 + IST_OFFSET);
    if (!Number.isFinite(ist.getTime())) continue;
    const date = ist.toISOString().slice(0, 10);
    const fromOpen = ist.getUTCHours() * 60 + ist.getUTCMinutes() - SESSION_START;
    const sessionClose = Date.parse(`${date}T15:30:00+05:30`);
    if (now < sessionClose || ist.getUTCDay() === 0 || ist.getUTCDay() === 6 ||
        fromOpen < 0 || fromOpen >= BARS_PER_SESSION * 5 || fromOpen % 5 !== 0 || ist.getUTCSeconds() !== 0) continue;
    const values = [bar.open, bar.high, bar.low, bar.close];
    const valid = values.every((value) => Number.isFinite(value) && value > 0)
      && bar.low <= Math.min(bar.open, bar.close) && bar.high >= Math.max(bar.open, bar.close);
    const session = byDate.get(date) ?? new Map<number, CandleDto | null>();
    session.set(fromOpen, valid && !session.has(fromOpen) ? bar : null);
    byDate.set(date, session);
  }

  return new Map(Array.from(byDate)
    .filter(([, session]) => session.size === BARS_PER_SESSION && [...session.values()].every((bar) => bar != null))
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, session]) => [date, [...session.entries()].sort(([a], [b]) => a - b).map(([, bar]) => bar!)]));
}

export function replayPaperPlan(
  bars: CandleDto[],
  input: PlanInput,
  window: { firstBar: number; lastBar: number } = { firstBar: 0, lastBar: 74 },
) {
  const plan = computePlan(input);
  const short = input.side === "short";
  const signedPrice = (price: number) => short ? -price : price;
  const target = Math.min(...plan.targets.map(({ price }) => signedPrice(price)));
  const trigger = signedPrice(input.entry);
  const stop = signedPrice(input.stopLoss);
  if (!Number.isInteger(window.firstBar) || !Number.isInteger(window.lastBar) || window.firstBar < 0 || window.lastBar >= BARS_PER_SESSION || window.lastBar < window.firstBar ||
      plan.quantity < 1 || !Number.isFinite(target) || bars.length !== BARS_PER_SESSION) {
    return { status: "invalid" } as const;
  }

  const feeRate = ((input.brokerageBps ?? 3) + (input.slippageBps ?? 5)) / 10_000;
  let entry: { index: number; price: number } | undefined;
  const close = (index: number, exitPrice: number, reason: "stop" | "target" | "session_end") => {
    const filled = entry!;
    const costs = plan.quantity * (filled.price + exitPrice) * feeRate;
    return {
      status: "closed" as const, reason, quantity: plan.quantity, entryPrice: filled.price, exitPrice,
      entryTime: bars[filled.index].time,
      exitTime: Number(bars[index].time) + (reason === "session_end" ? 300 : 0), costs,
      netPnl: plan.quantity * (signedPrice(exitPrice) - signedPrice(filled.price)) - costs,
    };
  };

  for (const [index, bar] of bars.entries()) {
    const favorable = short ? -bar.low : bar.high;
    const adverse = short ? -bar.high : bar.low;
    const open = signedPrice(bar.open);
    if (!entry) {
      if (index < window.firstBar || index > window.lastBar || favorable < trigger) continue;
      const fill = Math.max(open, trigger);
      const price = signedPrice(fill);
      const adjusted = computePlan({ ...input, entry: price });
      if (fill >= target || adjusted.quantity < plan.quantity) return { status: "gap_blocked" } as const;
      entry = { index, price };
    }
    // An opening print establishes which threshold was reached first.
    // When both levels occur later inside the bar, keep the stop-first assumption.
    if (index !== entry.index && open >= target) return close(index, signedPrice(target), "target");
    if (adverse <= stop) {
      return close(index, index === entry.index ? input.stopLoss : signedPrice(Math.min(open, stop)), "stop");
    }
    if (index !== entry.index && favorable >= target) return close(index, signedPrice(target), "target");
  }
  return entry ? close(bars.length - 1, bars[bars.length - 1].close, "session_end") : { status: "no_entry" } as const;
}
