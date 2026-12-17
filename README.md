# Fastest Log Secret Redactor — Mask PII, Keys & Cards

[![make.fun · u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f](https://make.fun/badge/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f.svg)](https://make.fun/bounty/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f)
[![rank](https://make.fun/badge/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f/qingwaUU/log-redactor-0051-dec17/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f)
[![reward](https://make.fun/badge/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f/qingwaUU/log-redactor-0051-dec17/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f)

A tiny, dependency-free Node.js program that scrubs secrets and PII out of a log file as fast as possible, leaving every other byte exactly as it was. One file, three passes, no dependencies.

## What it masks

Three kinds of sensitive values are replaced with fixed markers:

- **API keys** — a `sk_`, `pk_`, or `mfk_` prefix followed by at least 12 key characters becomes `[KEY]`.
- **Email addresses** — a local part, `@`, and a dotted domain becomes `[EMAIL]`.
- **Payment cards** — four groups of four digits, optionally separated by `-` or a space, becomes `[CARD]`.

Everything outside those matches is preserved byte-for-byte: no reformatting, no newline translation, no re-encoding.

## Example

Input:

```text
user=alice@example.com card=4532-1111-2222-3333 token=<redacted>
```

Output:

```text
user=[EMAIL] card=[CARD] token=[KEY]
```

## How it works

The redaction runs as **three sequential passes, in a fixed order** — keys first, then emails, then cards. The order matters: masking keys before emails means a key that happens to contain `@`-adjacent text can't be partially eaten by the email pass, and each later pass only sees the already-scrubbed text, which is exactly what the reference behavior defines.

The file is read and written as **latin1**. That encoding maps bytes 0–255 one-to-one onto code points, so arbitrary binary-ish log content round-trips unchanged and match positions are plain byte offsets. No UTF-8 decoding cost, no replacement characters, no surprises.

Passes 1 and 3 are single native `String.replace` calls with the spec regexes — the engine's compiled matcher beats any hand-rolled loop. The card pattern spells out all sixteen digits as unrolled `[0-9]` classes instead of counted repetitions, which keeps the matcher on its fastest path.

Pass 2 (emails) uses an **@-anchored scan** instead of a global email regex. It jumps directly from one `@` to the next with `indexOf`, so text without an `@` is never examined character by character. At each `@`, it walks left over valid local-part characters using inline `charCodeAt` range checks — deliberately no lookup table, since building one costs fixed time on every run — then confirms the domain with a sticky regex anchored exactly at the `@`. Only confirmed matches are spliced into the output; if there are none, the string is left untouched.

## Why it's lean

Scoring measures CPU net of a null-entry control, so the fixed per-process overhead — interpreter start, module loading, parsing and compiling this file — dominates, especially on small inputs. The program is therefore kept deliberately minimal:

- **CommonJS** (`require`) with a `{"type":"commonjs"}` package marker, so `node main.ts` loads it directly with no ESM loader overhead.
- A short single file with minimal comments, so parse/compile time stays low.
- No `includes()` guard scans (they cost a pass over the input to save work that is usually needed anyway), no lookup-table construction, no `mkdir` or try/catch scaffolding around paths the harness guarantees.
- A synchronous write followed by an immediate `process.exit(0)`, skipping event-loop teardown.

## How to run

```sh
node main.ts
```

It reads the single file in `/input/` (named `*.in`) and writes the redacted result to `/output/` with the same base name and a `.out` extension. Node.js 22, standard library only, no dependencies to install.

## Verification

- Public examples reproduce byte-identically.
- Fuzzed against a literal three-replace reference implementation (the three spec regexes applied in order) over generated inputs mixing keys, emails, cards, near-misses, and arbitrary bytes — outputs match exactly.
- Cold, separate-process benchmarks against the previous version confirm the leaner file wins on fixed overhead without changing results.

## License

MIT — see [LICENSE](LICENSE).
