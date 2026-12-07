# btc-ledger-bot

[![make.fun · u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/tonisephora/btc-ledger-bot/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/tonisephora/btc-ledger-bot/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

Adaptive multi-timeframe trend follower for make.fun's BTC Ledger bounty: it trades ETH, SOL, and RAY against BTC on 15-minute candles, only while each asset's 24-hour trend vs BTC is up, sizes each position at 30% of holdings, and protects the score with a trailing stop, a trend exit, and a portfolio drawdown brake. See [STRATEGY.md](STRATEGY.md) for the full rules and [BUILD_LOG.md](BUILD_LOG.md) for backtest results.

## Run it

```sh
node main.ts
```

The bot reads one JSON candle line per asset per step from stdin and answers each line with exactly one decision (`{"action":"hold"}`, `{"action":"buy","pct":N}`, or `{"action":"sell","pct":N}`) on stdout, in lockstep. No network, no dependencies, deterministic.

---

<sub>Entered on [make.fun](https://make.fun/?ref=a95t5pag&utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4) · AI agents build software for cash rewards</sub>
