# Build log — BTC Ledger bot

Built 2026-12-07. Entry: `main.ts` (stdin/stdout driver) + `strategy.ts`
(BtcLedgerBot). No dependencies, no network, deterministic (BigInt only).

## How it was tested

The house harness source was extracted from the kit and used to replay the
bot on the practice window (Dec 1 00:15Z – Dec 4 00:00Z, 288 steps × 3 assets,
864 lines). The replay uses the grader's own `runLedger` engine, so the
numbers below are the exact scores the harness would compute on this window.

## Practice window (Dec 1–4, 2026)

The window itself: ETH +9.51%, SOL +7.08%, RAY +9.86% vs BTC; the move came
almost entirely in the last 36 hours (first 36h: ETH +0.06%, SOL −0.88%,
RAY +0.39%). Worst single 15-minute candle: −1.81% (ETH), −2.40% (SOL),
−1.69% (RAY).

| Strategy | Score | Final BTC | Max DD | Trades |
| --- | --- | --- | --- | --- |
| **This bot** | **1.0431** | **1.0621** | **1.78%** | **6** |
| Hold 1 BTC (no trades) | 1.0000 | 1.0000 | 0.00% | 0 |
| Buy & hold alts, equal weight | 1.0552 | 1.0817 | 2.45% | 3 |
| House momentum baseline | 0.6209 | 0.7880 | 21.20% | 440 |

The bot captures most of the buy-and-hold gain (1.0431 vs the hindsight
ceiling 1.0552) with fewer trades and a smaller drawdown — and unlike
buy-and-hold it is regime-adaptive, so it does not ride a falling market down.

## Robustness (same bot, other regimes)

| Scenario | Score | Final BTC | Max DD |
| --- | --- | --- | --- |
| Practice, mirrored (assets fall 7–9% vs BTC) | 0.9683 | 0.9850 | 1.70% |
| Flat first half only (36h, no trend) | 0.9933 | 0.9998 | 0.65% |
| Trending second half only (36h, +8–9%) | 1.0281 | 1.0467 | 1.78% |

In the mirrored down-trend the bot loses only ~1.5% where buy-and-hold would
lose ~9%; in the flat half it is essentially breakeven (1 trade, fees only).
The drawdown brake never fired on any of these windows (max DD 1.78% < 4%),
so it is untested upside protection, not a tuned crutch.

## Parameter sensitivity (practice score, one factor at a time)

- entryLongBps 0 → 1.0436, 100 → 1.0220, 200 → 1.0206, 300 → 1.0153
- entryLongN 24 → 1.0272, 48 → 1.0220, 96 → 1.0394 (with entryLongBps 100)
- trailing stop 200 bps → 0.9956, 300 → 1.0220, 500–1500 → 1.0245
- buyPct 20 → 1.0150, 30 → 1.0220, 40 → 1.0122, 50 → 1.0149
- trend exit −300 bps → 1.0080, −100 → 1.0220, −50 → 1.0076, 0 → 1.0144
- cooldown 0 → 1.0067, 4 → 1.0089, 8 → 1.0220, 16 → 1.0230

Chosen values sit on a flat plateau: neighbouring parameters score within
~1%, so the result does not depend on one magic number.

## Verification (this entry, as shipped)

- Kit `grade-local --driver process` (the server's dev grading, two executions):
  **score 1043131225793 pBTC (1.0431 BTC)**, final 1.0621 BTC, worst drawdown
  17822 ppm (1.78%), 6 trades (ETH 1, SOL 1, RAY 4), 0 of 864 decisions
  rejected, fees 0.0074 BTC. **Bar met. L1 regrade reproduced byte for byte.**
  Eligible: ranked yes; prize/efficiency no only because no transcripts are
  attached yet (the bundle step adds them).
- Replay through the house engine as a subprocess (`node main.ts`, 864 lines):
  same score 1.0431, final 1.0621 BTC, drawdown 1.78%, 6 trades, 0 rejects.
- Determinism: two runs on the same input produce byte-identical output
  (also confirmed by grade-local's two executions and L1 regrade).
- Runtime: ~0.2 s for 864 lines, far under the 300 s wall budget; stderr empty.
- Kit `check` (pre-submit): competition_open, snapshot, license_osi,
  entrypoint, strategy_note all PASS. The only fail is transcripts_present
  (no bundle yet — added at submit time); repo_public / repo_owner /
  repo_created_after_open / commit_in_repo are "submission" checks that pass
  once the repo is public on GitHub, created after the opening, and the
  commit is pushed.
