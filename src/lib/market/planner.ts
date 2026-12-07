// Trade Planner — pure client-side risk/position sizing math.
// All inputs in absolute rupees / percent. No I/O; safe to unit-test.

export interface PlanInput {
  portfolioSize: number;   // total capital, ₹
  riskPct: number;         // % of portfolio you're willing to lose on this trade
  entry: number;           // entry price ₹
  stopLoss: number;        // stop-loss price ₹
  targets: number[];       // 1..N target prices ₹
  side: "long" | "short";
  brokerageBps?: number;   // per side, in basis points (10 bps = 0.10%)
  slippageBps?: number;    // per side
}

export interface PlanResult {
  riskPerShare: number;
  rupeeRisk: number;         // portfolio × risk%
  quantity: number;          // shares to buy/sell
  positionValue: number;     // qty × entry
  positionPctOfCapital: number;
  maxLoss: number;           // qty × riskPerShare + fees
  totalFees: number;         // brokerage + slippage, both sides
  breakeven: number;         // entry + fees converted per-share
  targets: Array<{ price: number; rr: number; profit: number; profitPct: number }>;
  warnings: string[];
}

const clampPositive = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);

export function computePlan(inp: PlanInput): PlanResult {
  const warnings: string[] = [];
  const portfolio = clampPositive(inp.portfolioSize);
  const riskPct = clampPositive(inp.riskPct);
  const entry = clampPositive(inp.entry);
  const sl = clampPositive(inp.stopLoss);
  const feeInputs = [inp.brokerageBps ?? 3, inp.slippageBps ?? 5];
  const validCosts = feeInputs.every((cost) => Number.isFinite(cost) && cost >= 0 && cost <= 10_000) && feeInputs[0] + feeInputs[1] < 10_000;
  const feeRate = validCosts ? (feeInputs[0] + feeInputs[1]) / 10_000 : 0;

  const side = inp.side;
  const riskPerShare = side === "long" ? entry - sl : sl - entry;
  const rupeeRisk = portfolio * (riskPct / 100);

  if (!entry || !sl) warnings.push("Enter a positive entry and stop");
  else if (riskPerShare <= 0) {
    warnings.push(side === "long" ? "Stop-loss must be below entry" : "Stop-loss must be above entry");
  }
  if (portfolio <= 0) warnings.push("Enter portfolio size");
  if (riskPct <= 0) warnings.push("Enter risk %");
  if (riskPct > 5) warnings.push("Risking more than 5% per trade is aggressive");

  if (riskPct > 100) warnings.push("Risk % must be 100 or less");
  if (!validCosts) warnings.push("Enter valid, non-negative trading costs");

  const unitStopCost = riskPerShare + (entry + sl) * feeRate;
  const validSizing = entry > 0 && sl > 0 && riskPerShare > 0 && riskPct <= 100 && validCosts;
  const quantity = validSizing
    ? Math.min(Math.floor(rupeeRisk / unitStopCost), Math.floor(portfolio / (entry * (1 + feeRate))), Number.MAX_SAFE_INTEGER)
    : 0;
  if (validSizing && quantity === 0 && portfolio > 0 && rupeeRisk > 0) warnings.push("Budget does not cover one share at this stop");
  const positionValue = quantity * entry;
  const positionPctOfCapital = portfolio > 0 ? (positionValue / portfolio) * 100 : 0;
  const totalFees = quantity * (entry + sl) * feeRate;
  const breakeven = side === "long" ? entry * (1 + feeRate) / (1 - feeRate) : entry * (1 - feeRate) / (1 + feeRate);
  const maxLoss = quantity * riskPerShare + totalFees;

  const targets = (inp.targets ?? [])
    .map((t) => clampPositive(t))
    .filter((t) => t > 0 && (side === "long" ? t > entry : t < entry))
    .map((price) => {
      const reward = side === "long" ? price - entry : entry - price;
      const profit = quantity * (reward - (entry + price) * feeRate);
      const rr = maxLoss > 0 ? profit / maxLoss : 0;
      const profitPct = portfolio > 0 ? (profit / portfolio) * 100 : 0;
      return { price, rr, profit, profitPct };
    });

  return {
    riskPerShare,
    rupeeRisk,
    quantity,
    positionValue,
    positionPctOfCapital,
    maxLoss,
    totalFees,
    breakeven,
    targets,
    warnings,
  };
}

const PREFS_KEY = "jarvis.market.planner.defaults";
export interface PlannerDefaults {
  portfolioSize: number;
  riskPct: number;
  brokerageBps: number;
  slippageBps: number;
}
export const DEFAULT_PLANNER: PlannerDefaults = {
  portfolioSize: 500000,
  riskPct: 1,
  brokerageBps: 3,
  slippageBps: 5,
};
export function loadPlannerDefaults(): PlannerDefaults {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PLANNER;
    return { ...DEFAULT_PLANNER, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_PLANNER;
  }
}
export function savePlannerDefaults(d: PlannerDefaults) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(d)); } catch { /* ignore */ }
}
