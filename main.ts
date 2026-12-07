// BTC Ledger bot: adaptive multi-timeframe trend follower with strict risk control.
//
// The strategy lives in strategy.ts (BtcLedgerBot). This file is only the wire:
// read one JSON candle line per asset per step from stdin, answer each line with
// exactly one decision before the next line is read, exit when stdin ends.
//
// The protocol (agent-fun/btc-ledger/v1), one JSON object per line each way:
//   - In: {"asset":"ETH","t":<close, ms>,"open":"…","high":"…","low":"…","close":"…","volume":"0"}
//     Prices are decimal integer strings in pBTC (10^-12 BTC) per whole unit.
//     Each 15-minute step sends one line per asset in the order ETH, SOL, RAY.
//   - Out: {"action":"hold"} | {"action":"buy","pct":N} | {"action":"sell","pct":N}
//     (N a whole number 20 to 100). Any other answer counts as a hold.
//     No hello comes first and nothing comes after the last line: stdin ends.
//
// Laid out like the kit's baselines: the grader runs `node /bot/main.ts` with this
// directory mounted at /bot. Erasable TypeScript (node 22 runs it as it is).
// Lines are split on "\n" alone, never on a lone "\r"; every line read is
// answered, an empty one or one it cannot read with a hold.

import { BtcLedgerBot } from './strategy.ts';

const bot = new BtcLedgerBot();

/**
 * Every line of stdin, split on "\n" alone and decoded as UTF-8: a "\r" stays inside its line (the replay never sends
 * one), an empty line is a line, and a last line with no newline is yielded too. Each is answered before the next is
 * read on.
 */
async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString('utf8');
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString('utf8');
}

for await (const line of stdinLines()) {
  // Wait for the pipe to take the answer before reading on: one line out per line in, in lockstep.
  if (!process.stdout.write(`${bot.decide(line)}\n`)) await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
}
