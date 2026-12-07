// BTC Ledger bot: adaptive multi-timeframe trend follower with strict risk control.
//
// Idea: the score is final BTC x (1 - worst drawdown), so a trade is only worth it
// when the trend is clearly up AND the exit is fast when it turns. The bot only
// holds an asset while its medium-term trend vs BTC is up, sizes each position at
// 30% of total holdings, exits on a trailing stop or a trend reversal, and has a
// portfolio-level drawdown brake that liquidates everything and cools down.
//
// All arithmetic is BigInt (prices are exact integer pBTC strings); no floats, no
// randomness, no wall clock, no network: two runs on the same candles decide
// identically. The bot mirrors the house ledger exactly (BTC balance, positions,
// pending fills, latest closes) so its equity and position views match the engine.
// Self-contained: no imports from the house kit (the entry must be our own code).
const STEP_MS = 15 * 60_000;

export interface BotParams {
  /** Minimum candles of history before any entry. */
  warmup: number;
  /** Entry: return over entryLongN candles must exceed this, in basis points. */
  entryLongN: number;
  entryLongBps: number;
  /** Entry: return over 32 candles (8h) must exceed this, in basis points. */
  entryMedBps: number;
  /** Entry: return over 8 candles (2h) must exceed this, in basis points. */
  entryShortBps: number;
  /** Buy size, percent of total holdings. */
  buyPct: number;
  /** Trailing stop: sell when close falls this far (bps) below the peak since entry. */
  trailBps: number;
  /** Trend exit: sell when 8h return falls below this, in basis points. */
  exitMedBps: number;
  /** Portfolio brake: sell everything when equity falls this far (bps) below peak. */
  brakeBps: number;
  /** Candles to wait before re-entering an asset after an exit. */
  cooldown: number;
  /** Candles of global cooldown after the portfolio brake fires. */
  brakeCooldown: number;
  /** How many closes of history to keep per asset. */
  history: number;
}

export const DEFAULT_PARAMS: BotParams = {
  warmup: 32,
  entryLongN: 96,
  entryLongBps: 0,
  entryMedBps: 100,
  entryShortBps: -50,
  buyPct: 30,
  trailBps: 500,
  exitMedBps: -100,
  brakeBps: 400,
  cooldown: 8,
  brakeCooldown: 16,
  history: 128,
};

const HOLD = '{"action":"hold"}';

interface Pending {
  side: 'buy' | 'sell';
  t: number;
  /** Buy: spend in pBTC. Sell: quantity in 1e-12 units. */
  amount: bigint;
}

export class BtcLedgerBot {
  private readonly p: BotParams;
  private btc = 10n ** 12n; // 1 BTC in pBTC
  private readonly qty = new Map<string, bigint>();
  private readonly latest = new Map<string, bigint>();
  private readonly entry = new Map<string, bigint>(); // fill price of current position
  private readonly peakSinceEntry = new Map<string, bigint>();
  private readonly pending = new Map<string, Pending>();
  private readonly closes = new Map<string, bigint[]>();
  private readonly cooldownUntil = new Map<string, number>();
  private globalCooldownUntil = -1;
  private liquidateStep = -1;
  private equityPeak = 10n ** 12n;
  private step = -1;
  private lastT = -1;

  constructor(params: BotParams = DEFAULT_PARAMS) {
    this.p = params;
  }

  /** Total holdings E: BTC balance + positions at latest closes, no fee. */
  private equity(): bigint {
    let e = this.btc;
    for (const [a, q] of this.qty) {
      if (q > 0n) e += (q * this.latest.get(a)!) / 10n ** 12n;
    }
    return e;
  }

  /** Return of `closes` over the last `n` candles, in basis points (integer, floored). */
  private static retBps(closes: bigint[], n: number): bigint | null {
    if (closes.length <= n) return null;
    const now = closes[closes.length - 1];
    const then = closes[closes.length - 1 - n];
    if (then <= 0n) return null;
    return (now * 10000n) / then - 10000n;
  }

  /** Apply the pending order of `asset` against this line (fill or rejection). */
  private settle(asset: string, t: number, open: bigint): void {
    const pend = this.pending.get(asset);
    if (!pend) return;
    this.pending.delete(asset);
    if (t !== pend.t + STEP_MS) return; // no candle at the next step: rejected, nothing changed
    if (pend.side === 'buy') {
      const afterFee = (pend.amount * 9970n) / 10000n;
      const q = (afterFee * 10n ** 12n) / open;
      if (q === 0n) return; // zero_qty: rejected, no BTC taken
      this.btc -= pend.amount;
      this.qty.set(asset, (this.qty.get(asset) ?? 0n) + q);
      this.entry.set(asset, open);
      this.peakSinceEntry.set(asset, open);
    } else {
      const gross = (pend.amount * open) / 10n ** 12n;
      this.btc += (gross * 9970n) / 10000n;
      this.qty.set(asset, (this.qty.get(asset) ?? 0n) - pend.amount);
      if ((this.qty.get(asset) ?? 0n) === 0n) {
        this.entry.delete(asset);
        this.peakSinceEntry.delete(asset);
      }
    }
  }

  /** One candle line in, one decision line out. */
  decide(line: string): string {
    let c: { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
    try {
      c = JSON.parse(line);
    } catch {
      return HOLD;
    }
    if (c === null || typeof c !== 'object') return HOLD;
    const { asset, t, open, close } = c;
    if (
      typeof asset !== 'string' ||
      !Number.isSafeInteger(t) ||
      typeof open !== 'string' ||
      typeof close !== 'string' ||
      !/^[0-9]{1,20}$/.test(open) ||
      !/^[0-9]{1,20}$/.test(close)
    ) {
      return HOLD;
    }
    const a = asset as string;
    const tt = t as number;
    const o = BigInt(open as string);
    const k = BigInt(close as string);
    if (o <= 0n || k <= 0n) return HOLD;

    if (tt !== this.lastT) {
      this.lastT = tt;
      this.step += 1;
    }
    // Settle this asset's pending order against this line's open.
    this.settle(a, tt, o);
    this.latest.set(a, k);
    const hist = this.closes.get(a) ?? [];
    hist.push(k);
    if (hist.length > this.p.history) hist.shift();
    this.closes.set(a, hist);
    if (!this.qty.has(a)) this.qty.set(a, 0n);

    // Track peak since entry for the trailing stop.
    const held = (this.qty.get(a) ?? 0n) > 0n;
    if (held) {
      const pk = this.peakSinceEntry.get(a) ?? 0n;
      if (k > pk) this.peakSinceEntry.set(a, k);
    }

    // Portfolio drawdown brake: trip once, then liquidate every held asset
    // on its line of the same step, and cool down globally afterwards.
    const e = this.equity();
    if (e > this.equityPeak) this.equityPeak = e;
    if (
      this.step > this.globalCooldownUntil &&
      e * 10000n < this.equityPeak * BigInt(10000 - this.p.brakeBps)
    ) {
      this.liquidateStep = this.step;
      this.globalCooldownUntil = this.step + this.p.brakeCooldown;
    }

    // Exits for a held position.
    if (held && !this.pending.has(a)) {
      const entry = this.entry.get(a)!;
      const pk = this.peakSinceEntry.get(a)!;
      const rMed = BtcLedgerBot.retBps(hist, 32);
      const liquidate = this.step === this.liquidateStep;
      const trailHit = k * 10000n < pk * BigInt(10000 - this.p.trailBps);
      const stopHit = k * 10000n < entry * BigInt(10000 - this.p.trailBps);
      const trendExit = rMed !== null && rMed < BigInt(this.p.exitMedBps);
      if (liquidate || trailHit || stopHit || trendExit) {
        const q = this.qty.get(a)!;
        this.pending.set(a, { side: 'sell', t: tt, amount: q });
        this.cooldownUntil.set(a, this.step + this.p.cooldown);
        return '{"action":"sell","pct":100}';
      }
      return HOLD;
    }

    // Entries: not held, no pending order, past warmup and cooldowns.
    if (held || this.pending.has(a)) return HOLD;
    if (hist.length <= this.p.warmup) return HOLD;
    if (this.step <= this.globalCooldownUntil) return HOLD;
    if (this.step <= (this.cooldownUntil.get(a) ?? -1)) return HOLD;
    const rLong = BtcLedgerBot.retBps(hist, this.p.entryLongN);
    const rMed = BtcLedgerBot.retBps(hist, 32);
    const rShort = BtcLedgerBot.retBps(hist, 8);
    if (rLong === null || rMed === null || rShort === null) return HOLD;
    if (
      rLong > BigInt(this.p.entryLongBps) &&
      rMed > BigInt(this.p.entryMedBps) &&
      rShort > BigInt(this.p.entryShortBps)
    ) {
      // Size the buy to the BTC actually available (balance less waiting buys).
      const waiting = [...this.pending.values()]
        .filter((x) => x.side === 'buy')
        .reduce((s, x) => s + x.amount, 0n);
      const avail = this.btc - waiting;
      const e2 = this.equity();
      if (avail <= 0n || e2 <= 0n) return HOLD;
      const maxPct = Number((avail * 100n) / e2);
      if (maxPct < 20) return HOLD;
      const pct = Math.min(this.p.buyPct, maxPct);
      const spend = (e2 * BigInt(pct)) / 100n;
      this.pending.set(a, { side: 'buy', t: tt, amount: spend });
      return `{"action":"buy","pct":${pct}}`;
    }
    return HOLD;
  }
}
