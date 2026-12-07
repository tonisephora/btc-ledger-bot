# Strategy — BTC Ledger trend follower

## The problem as scored

Score = final BTC × (1 − worst drawdown). Holding 1 BTC with no trades scores
exactly 1.0 but takes no prize, so the bot must trade — and every trade must earn
more than the 0.3% fee it pays each way, while never letting a drawdown eat the
gain. There is no shorting: the only way to "win" is to be long ETH, SOL, or RAY
while they rise against BTC, and to sit in BTC while they fall.

## Idea

A multi-timeframe trend follower with strict exits. The bot only holds an asset
while its trend against BTC is clearly up, and it gets out fast — on a trailing
stop, on a trend reversal, or on a portfolio-level drawdown brake — the moment
that stops being true. It never chases a single 15-minute candle: the house
momentum baseline (buy every up candle, sell every down candle) scores 0.62 on
the practice window because it pays the fee ~440 times and whipsaws; this bot
made 6 trades on the same window.

## Rules (all arithmetic in exact integer pBTC — BigInt, no floats, no randomness)

**Mirror ledger.** The harness never tells the bot its balance or fills, so the
bot mirrors the house ledger exactly: BTC balance, position quantities, pending
orders, latest closes, and equity. A pending order is applied when the asset's
next line arrives (it filled at that candle's open); if the next line is more
than one step later, the order was rejected and nothing changed. This mirror is
what sizes trades and drives the drawdown brake.

**Entry** (per asset, only when not holding, past 32 candles of history, and
not in cooldown): buy 30% of total holdings when

- the 24-hour return (96 candles) is positive, and
- the 8-hour return (32 candles) exceeds +1%, and
- the 2-hour return (8 candles) is above −0.5%.

The 24-hour filter is the point: in the practice window the first 36 hours
were flat (ETH +0.06%, SOL −0.88%) and the +8–9% move came in the last 36
hours. Entering on short-term noise in the flat half loses money; waiting for
the 24-hour trend to confirm captures the real move.

**Exits** (per asset, sell 100% — always a full close):

- trailing stop: close falls 5% below the peak since entry, or 5% below the
  entry fill price;
- trend exit: the 8-hour return falls below −1%;
- after any exit, an 8-candle (2-hour) cooldown before re-entering that asset.

**Portfolio drawdown brake.** Equity is tracked against its peak; if it falls
4% below peak, every position is liquidated on its line of that step and no
new entries are taken for 16 candles. This is the backstop for a crash regime
the per-asset stops are too slow for.

## Why this sizing

Three positions of 30% each put at most 90% of holdings to work, leaving a BTC
buffer so a buy is never rejected for insufficient funds (the bot also caps
each buy at the BTC actually available, net of orders still waiting to fill).
30% beat 20% and 40–50% in backtests: smaller sizes under-use a real trend,
larger sizes let one asset's drawdown dominate the portfolio score.

## What it does not do

- No leverage, no shorting (the harness does not offer either).
- No prediction of the final window's regime: in a down market it simply
  stays in BTC and scores near 1.0, which is the best a long-only bot can do.
- No fitting to the practice window beyond choosing robust parameters: the
  chosen values sit on a flat plateau (see BUILD_LOG.md) — neighbouring
  parameters score within ~1%, so the result does not depend on one magic
  number.

## Parameters

| Parameter | Value | Meaning |
| --- | --- | --- |
| warmup | 32 candles | history before any entry |
| entryLongN / entryLongBps | 96 candles / > 0 bps | 24h return must be positive |
| entryMedBps | > +100 bps | 8h return must exceed +1% |
| entryShortBps | > −50 bps | 2h return must be above −0.5% |
| buyPct | 30 | % of total holdings per buy |
| trailBps | 500 bps | trailing stop below peak/entry |
| exitMedBps | < −100 bps | trend exit on 8h return |
| brakeBps | 400 bps | portfolio drawdown brake |
| cooldown / brakeCooldown | 8 / 16 candles | re-entry waits |
