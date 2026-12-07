# Stock-ChatGPT Market end-to-end review

**7 December 2026 · India Standard Time**

## Release decision

Use the workspace for research and paper testing. The rendered UI and fixtures establish that the main workflows can load. A production release that depends on live prices or order writes needs open-session, account-specific evidence. The local Docker daemon was unavailable during this review, so Supabase and broker responses were simulated in the browser. No credentials, subscriptions, deployments, or real broker operations were used. Prior account and coverage observations are recorded in the 1 December workflow audit and 3 December Dhan comparison in the local workspace.

## Architecture and navigation

React and Vite render the interface. Supabase Auth establishes identity and the app loads the user's section permissions. React Query fetches account, chart, research, and order data. Supabase Edge Functions perform broker and vendor I/O and run jobs. Postgres stores authenticated configuration, instruments, candles, filings, analytical snapshots, paper tickets, and broker reconciliation evidence. The Kotak relay publishes normalized ticks to Supabase Realtime. The frontend overlays qualifying ticks on REST snapshots. Account access, market data, and execution are three separate capabilities.

| Surface | What renders and what drives it | Failure or acceptance check |
| --- | --- | --- |
| Sign-in and shell | Auth then route access, command palette, notifications and six Market sections. Alerts are polled once signed in. | Confirm role/RLS isolation with two users and explicit session expiry. Check navigation and keyboard order at 390 px. |
| Overview | Index strip, NSE breadth by universe or sector, daily recommendations, freshness and market readiness. Snapshot and live paths have distinct meanings. | Reconcile eligible universe, advancers, decliners, unchanged, missing and stale. Compare prices and prior close at the same exchange time. |
| Market scanner | All equities, dated universes, preset/custom filters, sortable/paginated table, saved columns and price/technical evidence. Live filter and settled snapshot inputs need provenance. | Verify the same filters against the same universe and data date. Test unavailable values and changing pages while ticks arrive. |
| Breakouts | Presets and filters surface trend/breakout evidence. History, pattern detail and score explanations show inputs and rule versions. | Compute thresholds using completed bars only and publish the count and reason for every excluded instrument. |
| Stock research search | Exchange-aware symbol lookup, research shortcuts and watchlist actions. | Test the same ticker on both exchanges, renamed securities, punctuation, and keyboard-only selection. |
| Equity chart | Candles, range and timeframe, volume, crosshair, studies, settings, levels, pattern markers, fullscreen, chart layout and archive selection. Quote/depth, session coverage, alerts, news, filings and fundamentals support the chart. | Check each interval and source. Show last verified bar, source, exchange timestamp, session and gaps. Never use delayed or provisional candles for entry signals. |
| Index detail | Chart, daily technicals, optional F&O and constituent tabs. The quote comes from index snapshots and eligible pushes. | Check cash-index and non-NSE calendars, point change versus percentage, constituent counts and option-chain availability. |
| Watchlists | Saved lists and instruments, live or last-known quotes, research navigation. | Distinguish a stale last-known price from a fresh print. Test empty and newly created lists and per-user isolation. |
| Score detail and explanation | Dated factors and rankings, indicator inputs, history and explanation. Backend calibration code estimates a relation to forward returns. The calibration route currently redirects to Breakouts. | Trace every value to source and data date. Restore a deliberate calibration view only after out-of-sample quality is measured. |
| Trade Desk | Daily shortlist and linked scan context, risk controls, Paper and Shadow, queued/open/closed tickets and session review. Shadow records hypothetical decisions without broker orders. | Exercise a complete session with two competing tickets, scheduled close, missed trigger, stale data and worker restart. |
| Planner and Paper Replay | Side, budget, risk percentage, entry, stop, targets, costs, position sizing, archived intraday replay and journal save. Paper watch queues a separate ticket. | Validate positive position size, historical coverage, realistic opening gaps, repeated saves, and parity between replay and paper fill assumptions. |
| Backtesting | Versioned daily-candle rules, symbol/range input, simulated trades, equity curve and saved runs. | Confirm actual usable bars, warm-up, corporate actions, timing, costs and no look-ahead. Requesting a range does not prove coverage. |
| Automation | Saved rules, dry run, live entry controls, risk limits, fills and reconciliation. Entry and exit scheduling are separate concerns. | Verify idempotency, stale quote rejection and restart. Stopping entries must preserve monitoring of existing exposure. |
| Portfolio and account | Funds, net value, P&L, allocation and snapshots. Dhan provides a separate read-only account view. | Reconcile funds, holdings and positions against the broker at the same timestamp. Show fallback age. |
| Holdings and Positions | Holdings and open position details, quantity and price, average cost, market value and P&L; position workflows include close/conversion where supported. | Verify partial exits, realized versus open P&L, carry/opening quantities and reconciled fees. |
| Trade Book and order ticket | Kotak order and trade history, manual ticket, modify/cancel actions, pending or terminal status, automation reconciliation and Kotak fill comparison. Dhan books are read-only in this app. | Keep partial fills pending. A broker acknowledgement is not a fill. Confirm lifecycle using supported test fixtures before a broker session. |
| Triggers | Conditional triggers, threshold and order status. Verify server-side evaluation separately from a browser tab or local notification. | Recheck concurrency, quote freshness, expiry, gap behavior and partial/unknown resolution before enabling. |
| Mutual funds | Separate fund research and AMFI NAV history. | Compare same scheme and plan variant, NAV date, growth/IDCW and stale/imported status. Keep fund execution a separate capability. |
| Settings | Shared system feed, Kotak connection, Dhan read account, filings/import controls and data health. | Present source-specific credential expiry, market-data entitlement, feed health and write permission. Groww currently has no working adapter in this checkout. |

### Chart and component map

- **Input and identity:** `SymbolSearchInput`, market/index selector, exchange selector and watchlist actions. Backend must map dated exchange, segment and instrument IDs without ticker guessing.
- **Plot and controls:** `CandleChart`, `ChartToolbar`, `ChartLegend`, `FullscreenShell`, volume profile primitive, indicator settings and pattern panels. Equity and index pages use the same canvas library. Study panels must make timeframe, warm-up and sampled date clear.
- **Market context:** `MarketStrip`, `BreadthPanel`, movers, `CandleCoverage`, `MarketDepthLadder`, `MarketReadiness`, and `PriceSourceChip`. Subscription health is a separate field from instrument quote freshness.
- **Research context:** alerts, `NseFilings`, score badge/history/weights/calibration, scan evidence/history and saved presets. Every decision should carry a rule or model version and data snapshot.
- **Execution and simulation:** `OrderTicket`, `ClosePositionModal`, `PaperRiskControls`, `PaperTickets`, `PaperReplay`, `PaperSessionReview`, `ShadowSession`, `OrderReconciliation`, and comparison of broker records versus fills.
- **Account and feed:** `BrokerConnectPanel`, `KotakReconnectModal`, `SystemFeedPanel`, `DhanAccount`, account health, funds and portfolio allocation. Keep credentials out of the browser and allow user-specific capability revocation.

## How to apply a strategy in Paper

1. From **Market scanner**, choose a dated preset or a ticker. Open **Stock research** and verify source, timestamp, historical coverage and latest material filings. From a matched shortlist, open **Trade Desk → Plan paper trade** to retain the saved scan and rule version.
2. In **Planner**, choose long or short, set paper capital, risk %, entry, a protective stop on the correct side, one or more targets, brokerage and slippage. Quantity is bounded by available capital and the estimated loss at the stop including costs. A stop is an estimated exit level and a gap can increase the loss.
3. Start with **Paper Replay → Load historical sessions**. Pick a complete five-minute session and the allowed entry window. Run replay and save the result to the **Paper journal**. The replay starts each selected session with the same budget, models the nearest target, and uses regular NSE hours. Its result differs from a live sequence of quotes and partial fills.
4. Under **Watch this plan in paper mode**, create a prospective ticket after reviewing the entry window, timed exit and risk controls. Choose the level trigger, an observed crossing or the EMA crossover the app supports. The EMA condition uses completed candles. A linked ticket also requires a current settled shortlist and its permitted next session. A quote crossing during an outage needs recorded evidence before a fill.
5. Follow **Waiting → Open → Closed**, or the applicable failed, cancelled, missed or unresolved status. Compare the trigger evidence, entry/exit price and time, quantity, estimated costs and net P&L. Review the **Paper session** and **Paper journal** at the end. Keep Paper and Shadow separate from live automation permissions.

**Illustration using invented prices.** A ₹10,000 paper budget at 1% risk gives ₹100 maximum modeled loss. A ₹100 long entry with a ₹95 stop leaves ₹5 per share before fees and slippage, so the theoretical ceiling is 20 shares before the app's cost guard. At a ₹110 target, the gross gain on 20 shares would be ₹200. Actual costs and opening gaps can change both outcomes.

## Order lifecycle

1. **Draft:** capture account and broker, instrument ID, exchange and segment, quantity/lot size, tick size, side, product, validity, order type, trigger/limit, selected quote and timestamp. Separate regular, after-market and exchange-triggered behavior.
2. **Preflight:** authenticate and validate route, session, known capability, side/quantity, risk, available funds/margin, exchange constraints and any explicit confirmation. Enabling automation is a separate action with a clear scope.
3. **Intent claim:** persist a stable client order key scoped to the user. Match intent contents for repeated keys and claim once, before any broker call.
4. **Submission:** send to the chosen broker. Persist its order ID if acknowledged. Treat transport loss or uncertain acknowledgement as unresolved, then reconcile by broker book or reference. Never fail over order writes to a different broker.
5. **Execution events:** normalize pending, open, triggered, partial, filled, rejected, cancelled, expired and unresolved. Use a push feed where supported, plus a REST recovery poll. Deduplicate by broker order and trade IDs, and reconcile cumulative fill quantity with fills. A cancel can race a fill.
6. **Exit and carry:** apply protective or timed exits to remaining filled quantity. Track modifications, rejected exits, closing-auction gaps, carry decisions and process restarts. Keep positions open in the ledger until broker evidence resolves them.
7. **Settlement:** reconcile order book, trade book, fills, positions and funds. Attribute fees and realized/unrealized P&L consistently and retain a trace from rule to order, fill, and final state.

The current manual handler uses Kotak; automated intents have a separate ledger. In this review the manual retry claim became atomic, and failures after submission starts now return a verification-required outcome. Broker-independent references, unique normalized events, a single reconciliation model, crash recovery, and an integration test for simultaneous retry remain priorities.

## Official data and account capabilities

| Source | What is available | Stock-ChatGPT wiring and decision |
| --- | --- | --- |
| Kotak Neo | Official REST quotes, instrument discovery, historical API, market/order WebSockets and trading. Kotak advertises zero Trade API subscription charges; brokerage and entitlement terms are separate. | Existing feed and resolver, with separate account/session roles. Verify current market-data access before relying on it. This is the first no-subscription feed to test. [Trade API](https://www.kotakneo.com/platform/kotak-neo-trade-api/) · [Official API repository](https://github.com/Kotak-Neo/Kotak-Neo/tree/main/docs) · [Historical API announcement](https://www.kotakneo.com/bulletins/kotak-neo-trade-apis-just-got-more-powerful/) |
| DhanHQ | Trading API and separate paid Data API. The Data API includes REST snapshots, WebSocket feeds and historical intraday. Dhan currently lists ₹499 plus tax per month for the Data API. | Existing read-only funds, holdings, positions, orders and trades, plus Dhan five-minute backfill parser/worker. The default real-time quote stream is not a Dhan stream. Verify entitlement, instrument mapping and authorized read access before integration. [Dhan docs](https://docs.dhanhq.co/pricing) · [Subscription cost](https://dhan.co/support/platforms/dhanhq-api/how-does-the-dhanhq-data-api-subscription-work/) |
| Groww | Official REST, historical candles, SDK streams with order/position updates, account and order APIs. Groww lists ₹499 plus tax per month. | No implemented Groww connection in this checkout. Add read capability first only after verifying entitlement. Avoid scraping the account web interface for the feed. [Groww API](https://groww.in/trade-api) · [Groww Feed](https://groww.in/trade-api/docs/python-sdk/feed) |
| NSE settlement and filings | Exchange closing archives, corporate actions and published financial-result filings, including XBRL. | Keep settled daily prices separate from live ticks. Ingest publication time, period, standalone/consolidated scope, unit scale, restatements and original filing link. Financial ratios require verified denominators and point-in-time adjustments. [NSE corporate filings](https://www.nseindia.com/companies-listing/corporate-filings-financial-results) |
| Delayed or stored fallback | Local archives and available Yahoo fallback are useful for research coverage with appropriate permissions. | Label their source and clock. No order or paper trigger from an unqualified delayed quote. Verify distribution and storage rights before sharing licensed data. [NSE data policy](https://betanseapi.nseindia.com/static/market-data/nse-data-policy) |

Retail API execution must follow the account's broker onboarding and the applicable exchange requirements. Verify whitelisted IP and required approvals before activating writes. [NSE implementation standards](https://nsearchives.nseindia.com/content/circulars/INVG67858.pdf) · [Kotak static IP guide](https://www.kotakneo.com/platform/kotak-neo-trade-api/static-ip-details/)

## Forward-looking research

Define separate questions such as the distribution of returns over the next five completed five-minute bars or five trading sessions. Establish simple zero-return and historical quantile baselines beside any model. Build point-in-time features from completed bars, adjusted corporate actions, filings published by prediction time, spreads, volume, market regime, and constituent data. Missing coverage means the app should withhold the estimate.

Split by chronological date, with a gap that prevents overlapping labels from leaking into validation. Fit and calibrate on training/validation only. Compare against the baselines using held-out direction calibration, error and interval coverage, per liquidity/session cohort. Reproduce results after fees, spreads and slippage in replay and then Shadow. Publish median and uncertainty range, horizon, sample size, data cutoff, benchmark comparison and model version as a forecast panel visually distinct from candles. Existing ranks, chart levels and projected technical drawings are research signals and require this separate validation before they can represent forecast probabilities. No model in this review was trained or approved to drive orders. [Time-ordered validation](https://scikit-learn.org/stable/modules/generated/sklearn.model_selection.TimeSeriesSplit.html)

## Delivery plan and required acceptance evidence

| Priority | Work | Ready when |
| --- | --- | --- |
| P0 | Reconciliation and order intent. Unify manual, automation and trigger states; enforce stable keys, upstream IDs or tags, normalized fill IDs and replayable transitions. Validate market order guards and per-symbol margin. | Concurrent retry submits at most once. A lost response, missing order ID, preflight rejection, late fill, partial cancel, duplicate event and restart all converge in a fixture/sandbox. Broker write tests need separate authorization. |
| P0 | Market-data eligibility. Track exchange event time, receive time, source, delay, session, instrument IDs and provenance throughout. Reconnect/resubscribe and REST-reconcile gaps. Keep official closing price and live snapshots distinct. | During an open session compare index, liquid, illiquid, SME and new listings at open/midday/close. Confirm stale or unknown source cannot trigger a fill, and explain all gaps. |
| P1 | Historical quality and chart parity. Normalize 1m/5m/15m/1h/daily/weekly/monthly, archive ranges, corporate actions, missing data and special sessions. Evaluate zoom and keyboard behavior, chart source, timeframe and touch. | Sample candles and volume reconcile with the correct broker or settlement, including session boundaries. Display provisional candle state. No synthetic missing OHLCV or volume jumps. |
| P1 | Paper lifecycle and engine parity. Use one versioned rule model across Backtesting, Replay, Shadow and forward Paper. Simulate cash reservations, opposing triggers, quantity/lot rules, partial fills, gaps, time exits, carry and costs. | Compare the same exact scenario through all four modes with explicit rules and evidence for differences. Session journal totals reconcile to the simulated fills. |
| P1 | Broker adapters and capability panel. Verify Kotak read-only markets/book, Dhan account plus optional data, and Groww after entitlement. Use dated instrument mapping, expiry checks, cooldowns, rate limits and server-only credentials. | Each capability shows a real response, last success, provider, scope and failure reason. A second feed can substitute for eligible read data while broker account and order identity stay fixed. |
| P1 | Repair fundamentals, technicals and EOD data. Run dated ingestion → normalize → validate → commit → derive → publish, independently observable per dataset. Add exchange filings, point-in-time announcements, adjusted price history, QA for RSIs/EMAs/ATR and restatements. | Repaired dates advance each stage once. No duplicate outputs on repeat. New/SME listings show measurable exclusions. Spot-check fundamentals against original XBRL. |
| P2 | Forecast research and calibration. Use the evaluation above and show forecasts only for validated horizons/cohorts. | Beat simple baselines on predeclared held-out criteria. Report uncertainty and show rejected cohorts. Keep decisions in Shadow until further reviewed. |
| P2 | UI and operations. Strengthen empty/error states, source and time everywhere, fixed-width planner sections, keyboard/focus, contrast, field errors, table virtualization and operator health alerts. | Confirm real layout with populated fixtures at 390 and 1440 px, and verify on a phone. Measure route load, tick batch render cost, and keyboard-only workflows. |

Use the existing [TradingView Lightweight Charts](https://github.com/tradingview/lightweight-charts) renderer instead of adding a duplicate chart engine. Use [backtesting.py](https://github.com/kernc/backtesting.py) as a reference or separately licensed comparator and verify its [license](https://github.com/kernc/backtesting.py/blob/master/LICENSE.md) before reusing code. The [Kotak Neo official repos](https://github.com/Kotak-Neo) and [DhanHQ Python SDK](https://github.com/dhan-oss/DhanHQ-py) are reference implementations for timestamp, subscription and order schemas. Free code does not grant broker data access or redistribution rights.

## Implementation and publication

The walkthrough describes the local Market checkout, which includes work beyond the current GitHub baseline. The review commit carries the chart and manual-order fixes and a self-contained historical Replay and Journal in Planner. Replay filters the sessions returned by the existing candles route. The broader archived history, Trade Desk, live Paper worker, and broker data work described above are part of the local setup or the plan.

## Implemented in the reviewed checkout

| Finding | Change |
| --- | --- |
| Order intent retries read then update a failed row without asserting exclusive ownership. A transport failure could also make an order retryable after it reached the broker. | Conditional failed-to-pending claim before broker I/O. Unknown outcomes and missing acknowledgements require verification. |
| Chart roll used local wall time and the previous close as the next bar's open. Index charts labeled almost every non-Kotak source as Yahoo and could plot settled prices as live inputs. | Plot eligible broker events by exchange time; reject earlier and cross-session events and series gaps. Use the first observed print for a new provisional candle and show the actual index source. |
| The timeframe controls uppercased 1m and 1M into the same visible label, and a joined channel could be presented as live before a tick arrived. | Preserved the visible timeframe case, added explicit accessible interval names and show “waiting for ticks” until the relay reports data. A single volume pane now receives at most 28% of the chart height budget, leaving the price plot visible on mobile. |
| Replay excluded the current day even after a complete session. A later candle that opened beyond the target could incorrectly take the stop on a subsequent retracement. | Accept complete sessions once 15:30 IST passes and process observable opening targets first. Preserve stop-first when the within-candle ordering is unknowable. Recorded replay model version is now `nse-5m-3`. |

## Render and build evidence

- Rendered 20 market routes in Chromium at 1440 px and 390 px. Opened all seven listed intervals on both stock and index charts at both widths. Fixture candles exercised rendering and field wiring; their prices are invented and do not validate aggregation or provider parity.
- Completed a historical replay in the browser on both viewports and obtained identical displayed fill, fees and P&L. Saved-run persistence still needs a connected database test.
- No route raised a page exception in the final fixture run. No document-wide horizontal overflow was detected. The mobile subnavigation intentionally scrolls sideways, so improve the affordance for hidden tabs. The desktop Trade Desk renders repeated-looking screening controls that need DOM, keyboard and form-state review.
- The production build completed. The initial entry chunk is about 567 kB minified before compression, above the configured 500 kB warning. Route splitting already exists; use the bundle graph to target changes.
- TypeScript and 410 automated tests passed. A separate mocked manual-order handler check exercised concurrent retry, acknowledgement replay and post-submit timeout. Database concurrency and broker recovery remain release gates.

## Verification boundaries

- Browser fixture includes a signed-in user, sample historical prices and disconnected broker states. This verifies rendering, route access, surfaced state and supported interactions without any broker request. It cannot certify account entitlements or current feed accuracy.
- Visual inspection used desktop and emulated mobile widths. Production contrast, screen-reader use, physical-device gestures, dense live table performance and special market sessions need further testing.
- Deployment, migration state and live settlement/reconciliation require a running target Supabase environment. The current changes are local.
