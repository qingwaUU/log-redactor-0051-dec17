# Fastest Log Secret Redactor — Mask PII, Keys

[![make.fun · u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f](https://make.fun/badge/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f.svg)](https://make.fun/bounty/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f)
[![rank](https://make.fun/badge/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f/qingwaUU/log-redactor-0051-dec17/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f)
[![reward](https://make.fun/badge/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f/qingwaUU/log-redactor-0051-dec17/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f)

A single-file Node.js program (`main.ts`, plain JavaScript, standard library only) that redacts secrets and PII from a log file as fast as possible in a cold, one-shot process. It masks:

- API keys — `sk_…`, `pk_…`, or `mfk_…` plus 12+ key characters → `[KEY]`
- Email addresses → `[EMAIL]`
- Card numbers — four groups of four digits, optionally separated by single spaces or hyphens → `[CARD]`

Everything else is preserved byte-for-byte: line endings (including
CRLF), spacing, a missing final newline, and any non-ASCII bytes in
the log all come through exactly as they went in. Only the three
masked patterns above ever change.

## Example

Input:

```
user=alice@example.com token=sk_abcdefghijklmnop card=4532-1111-2222-3333
```

Output:

```
user=[EMAIL] token=[KEY] card=[CARD]
```

## Approach

The semantics are exactly three sequential passes, each on the previous pass's output, equivalent to these global regex replacements in order:

1. `/(sk|pk|mfk)_[A-Za-z0-9_-]{12,}/g` → `[KEY]`
2. `/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g` → `[EMAIL]`
3. `/\b(?:\d{4}[- ]?){3}\d{4}\b/g` → `[CARD]`

**Byte identity via latin1.** The file is read/written as latin1, which maps each byte to the code point of the same value, so decode/encode round-trips every byte exactly — CRLF, a missing final newline, and non-ASCII/invalid-UTF-8 bytes pass through untouched. Safe for matching because every pattern class is ASCII-only and JavaScript's `\b` is an ASCII word boundary, so bytes ≥ 128 are non-word characters matching no class, exactly as the raw bytes behave.

**Native passes where possible.** Keys and cards each use a single native global `replace`, so scanning happens inside the regex engine rather than in JS. The card pattern unrolls its `{4}` repetitions into explicit `[0-9]` classes to avoid counted-repetition overhead, with identical matching. Cheap guards (`includes('k_')`, `includes('@')`) skip compiling a pattern when the input cannot contain a match.

**@-anchored email scan.** Email is the exception: the global email regex tries its local-part class at nearly every position, the dominant cost. Instead, the program jumps from `@` to `@` with native `indexOf`, expands left over the maximal local-part run via a 256-entry `Uint8Array` table, and applies the original domain pattern as a sticky (`y`-flag) regex anchored at the `@`. Output is rope-built from slices (untouched spans copied once); no-match text returns as the original string.

**Cold-start rationale.** The program runs once per test in a fresh process, so no warm JIT amortizes setup: minimizing JS-level loop work and regex compilations matters more than warm throughput. Hence two pure native replaces, the only JS loop running per `@` rather than per character, guards avoiding pattern compilation on inputs that cannot match, `/output` created only if the first write fails, and direct exit after the synchronous write instead of paying runtime teardown.

## Exactness notes

- **Order matters.** Keys → emails → cards, each on the previous output. A key inside an email-like string (e.g. a `sk_…` local part) is replaced first, leaving `[KEY]@…`, which no longer forms an email — only `[KEY]` appears, matching the reference.
- **Email followed by card.** `alice@example.com 4532 1111 2222 3333` → `[EMAIL] [CARD]`: the email pass leaves the digits untouched; the card pass then matches them.
- **Trailing digit after TLD.** `a@b.co1` → `[EMAIL]1`: `[A-Za-z]{2,}` stops before the digit; the sticky domain regex preserves the original greedy/backtracking exactly.
- **Five card groups.** The leftmost four groups match as one card, the fifth is left as-is (`[CARD] 5555`) — the pattern consumes exactly sixteen digits and resumes after the match.
- **Non-ASCII next to matches.** Bytes ≥ 128 adjacent to a match neither extend nor block it (non-word, non-class) and are copied through unchanged.

## How to run

```
node main.ts
```

Reads the single file in `/input` (name ends in `.in`), redacts it, writes `/output/<id>.out`, creating `/output` if needed. Node 22, no dependencies.

## Verification

- **Public examples:** outputs compared byte-for-byte against expected results.
- **Fuzzing:** randomized inputs (mixed secrets, near-misses, separators, non-ASCII bytes, CRLF, no trailing newline) checked against a literal reference of the three spec regex replacements in order; outputs must be identical.
- **Benchmarks:** timed as cold, separate processes (one fresh `node main.ts` run per measurement, as scored) against the previous version, on large practice, dense (many matches), tricky (many near-misses), and sparse (few matches) inputs.
