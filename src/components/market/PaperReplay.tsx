import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Play } from "lucide-react";
import { useSession } from "@/lib/useSession";
import { supabase } from "@/integrations/supabase/client";
import { callMarketFn } from "@/lib/market/api";
import { completePaperSessions, PAPER_REPLAY_MODEL, replayPaperPlan } from "@/lib/market/paperReplay";
import { computePlan, type PlanInput } from "@/lib/market/planner";
import type { CandlesResponse } from "@/lib/market/types";
import "./paperReplay.css";

const sessionFormat = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const formatMarketSession = (date: string) => sessionFormat.format(new Date(date));

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const clock = new Intl.DateTimeFormat("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata", hour12: false });
const sourceLabels: Record<string, string> = { yahoo: "Yahoo Finance", kotak_neo: "Kotak Neo", cache: "Stored broker candles", mixed: "Mixed historical sources" };
const exitLabels = { stop: "Stop hit", target: "Target hit", session_end: "Session close" };

type DayResult = { date: string; result: ReturnType<typeof replayPaperPlan> };
type SavedRun = { id: string; symbol: string; source: string; created_at: string; results: DayResult[] };
const db = supabase as any;
const journalKey = ["market", "paper-journal"];
const signed = (rows: DayResult[]) => rows.reduce((total, row) => total + (row.result.status === "closed" ? row.result.netPnl : 0), 0);
const closedCount = (rows: DayResult[]) => rows.filter((row) => row.result.status === "closed").length;
const timeIndex = (value: string) => {
  const [hours, minutes] = value.split(":").map(Number);
  return value ? (hours * 60 + minutes - 555) / 5 : NaN;
};

export function PaperJournal() {
  const { session } = useSession();
  const query = useQuery({
    queryKey: [...journalKey, session?.user.id],
    enabled: !!session?.user.id,
    queryFn: async (): Promise<SavedRun[]> => {
      const { data, error } = await db.from("market_paper_runs").select("id,symbol,source,created_at,results").order("created_at", { ascending: false }).limit(15);
      if (error) throw error;
      return data ?? [];
    },
  });
  return (
    <section className="market-surface paper-replay">
      <header className="market-panel-head"><h2>Paper journal</h2></header>
      <div className="market-side-body">
        {query.isPending ? <p>Loading paper runs…</p> : query.isError ? <p>Paper journal unavailable.</p> :
          !query.data?.length ? <p>No saved paper runs.</p> : query.data.map((run) => (
            <details key={run.id} className="paper-assumptions">
              <summary>{run.symbol} · {run.results.length} {run.results.length === 1 ? "session" : "sessions"} · {closedCount(run.results)} closed · {money.format(signed(run.results))} net</summary>
              <p>{sourceLabels[run.source] ?? run.source} · Saved {new Date(run.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST</p>
              <ul>{run.results.map(({ date, result }) => (
                <li key={date}>{formatMarketSession(date)} · {outcome(result)}
                  {result.status === "closed" && <div>{result.quantity} shares · Entry {money.format(result.entryPrice)} · Exit {money.format(result.exitPrice)} · Costs {money.format(result.costs)}</div>}
                </li>
              ))}</ul>
            </details>
          ))}
      </div>
    </section>
  );
}

function outcome(value: DayResult["result"]) {
  if (value.status === "closed") return `${exitLabels[value.reason]} · ${money.format(value.netPnl)} net`;
  if (value.status === "no_entry") return "Entry price was never reached during the entry window.";
  if (value.status === "gap_blocked") return "Entry skipped. The gap exceeded the planned risk or reached the target.";
  return "This plan could not be replayed.";
}

export function PaperReplay({ symbol, input }: { symbol: string; input: PlanInput }) {
  const [date, setDate] = useState("");
  const [first, setFirst] = useState("09:20");
  const [last, setLast] = useState("14:55");
  const [result, setResult] = useState<{ id: string; key: string; results: DayResult[] }>();
  const qc = useQueryClient();
  const history = useMutation({
    mutationFn: async (through: string) => {
      const response = await callMarketFn<CandlesResponse>("market-candles", {
        symbol, exchange: "NSE", timeframe: "5m", range: "10d", allow_delayed: true,
      });
      const source = response.history_source && response.history_source !== "none" ? response.history_source : response.provider ?? "";
      const sessions = sourceLabels[source] ? completePaperSessions(response.candles ?? []) : new Map<string, import("@/lib/market/types").CandleDto[]>();
      if (through) for (const date of sessions.keys()) if (date > through) sessions.delete(date);
      return { source, sessions: new Map([...sessions].slice(0, 20)) };
    },
    onSuccess: ({ sessions }) => { setDate(sessions.keys().next().value ?? ""); setResult(undefined); },
  });
  const save = useMutation({
    mutationFn: async (run: NonNullable<typeof result>) => {
      const { error } = await db.from("market_paper_runs").insert({
        id: run.id, symbol, source: history.data?.source, plan: { ...input, firstEntryIst: first, lastEntryIst: last, model: PAPER_REPLAY_MODEL }, results: run.results,
      });
      if (error && error.code !== "23505") throw error;
      return run.id;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: journalKey }),
  });
  const dates = [...(history.data?.sessions.keys() ?? [])];
  const window = { firstBar: timeIndex(first), lastBar: timeIndex(last) };
  const validWindow = Number.isInteger(window.firstBar) && Number.isInteger(window.lastBar) && window.firstBar >= 0 && window.lastBar <= 74 && window.firstBar <= window.lastBar;
  const key = JSON.stringify([date, input, first, last]);
  const plan = computePlan(input);
  const ready = plan.quantity > 0 && plan.targets.length > 0;
  const current = result?.key === key ? result : undefined;
  const single = current?.results.length === 1 ? current.results[0].result : undefined;
  return (
    <section className="market-surface paper-replay">
      <header className="market-panel-head"><div><h2>Paper replay</h2><p>Replay one or more completed NSE sessions with five-minute candles.</p></div></header>
      <div className="market-side-body">
        {!symbol && <p>Select an NSE stock to load sessions.</p>}
        {symbol && <form className="paper-controls" onSubmit={(event) => {
          event.preventDefault();
          const through = String(new FormData(event.currentTarget).get("through") ?? "");
          if (!history.isPending) history.mutate(through);
        }}>
          <label>Available sessions through <input type="date" name="through" disabled={history.isPending}
            onInput={() => { history.reset(); setResult(undefined); }} /></label>
          <button className="market-action" type="submit" disabled={history.isPending}>
            {history.isPending ? "Loading sessions…" : "Load historical sessions"}
          </button>
        </form>}
        {history.isError && <p role="status">Historical candles unavailable. Try loading sessions again.</p>}
        {history.isSuccess && dates.length === 0 && <p role="status">No completed five-minute session was returned for {symbol}.</p>}
        {dates.length > 0 &&
          <>
            <div className="paper-controls">
              <label>Session <select value={date} onChange={(event) => setDate(event.target.value)}>
                <option value="all">All {dates.length} completed sessions</option>
                {dates.map((day) => <option value={day} key={day}>{formatMarketSession(day)}</option>)}
              </select></label>
              <label>First entry (IST)<input type="time" value={first} step={300} onChange={(event) => setFirst(event.target.value)} /></label>
              <label>Last entry (IST)<input type="time" value={last} step={300} onChange={(event) => setLast(event.target.value)} /></label>
              <button className="market-action" disabled={!date || !ready || !validWindow} type="button" onClick={() => {
                const selected = date === "all" ? [...dates].reverse() : [date];
                const results = selected.flatMap((day) => {
                  const bars = history.data?.sessions.get(day);
                  return bars ? [{ date: day, result: replayPaperPlan(bars, input, window) }] : [];
                });
                if (results.length) setResult({ id: crypto.randomUUID(), key, results });
              }}><Play size={15} aria-hidden="true" /> Replay trade</button>
            </div>
            <p>Source: {sourceLabels[history.data?.source ?? ""]}. {!validWindow ? "Choose five-minute entry times between 09:15 and 15:25 IST." : ready ? "Each session starts with the same paper budget." : "Set a valid entry, protective stop, target and size for the selected direction."}</p>
          </>
        }
        {current && <div className="paper-result" role="status">
          {single ? <>
            <strong>{outcome(single)}</strong>
            {single.status === "closed" && <p>{single.quantity} shares. Entry {money.format(single.entryPrice)} in the {clock.format(Number(single.entryTime) * 1000)} IST candle. Exit {money.format(single.exitPrice)} {single.reason === "session_end" ? "at" : "in the"} {clock.format(Number(single.exitTime) * 1000)} IST{single.reason === "session_end" ? "" : " candle"}. Estimated costs {money.format(single.costs)}.</p>}
          </> : <>
            <strong>{closedCount(current.results)} of {current.results.length} sessions traded · {money.format(signed(current.results))} total net</strong>
            <ul>{current.results.map(({ date: day, result: value }) => <li key={day}>{formatMarketSession(day)} · {outcome(value)}</li>)}</ul>
          </>}
          <button className="market-inline-button" type="button" disabled={save.isPending || save.data === current.id} onClick={() => save.mutate(current)}>
            {save.data === current.id ? "Saved to paper journal" : save.isPending ? "Saving…" : "Save paper run"}
          </button>
          {save.isError && <p>Could not save the paper run. Retry to keep it in your journal.</p>}
        </div>}
        <details className="paper-assumptions"><summary>Replay assumptions</summary>
          <p>Long entries trigger above the level and short entries trigger below it, using the opening price if it has already crossed. Targets are checked after the entry candle. A gap through the stop fills at the open. If a later candle opens beyond the target, the target fills at its planned price. When both levels are reached within a candle and the sequence is unknown, the stop takes priority. An open paper position exits at the final candle close. This replay sends no broker orders.</p>
        </details>
      </div>
    </section>
  );
}
