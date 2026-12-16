# Fast Log Secret Redactor — Mask API Keys, Emails & Card Numbers

[![make.fun · u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f](https://make.fun/badge/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f.svg)](https://make.fun/bounty/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f)
[![rank](https://make.fun/badge/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f/qingwaUU/log-redactor-0051-dec17/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f)
[![reward](https://make.fun/badge/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f/qingwaUU/log-redactor-0051-dec17/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f)

Masks secrets and PII in log files at full speed: API keys become
`[KEY]`, email addresses become `[EMAIL]`, and card numbers become
`[CARD]`. Everything else is preserved byte-for-byte — CRLF line
endings, a missing final newline, and non-ASCII bytes all pass through
untouched.

```
user=alice@example.com token=sk_live_abcdefghijklmnop card=4532-1111-2222-3333 ok=200
```
becomes
```
user=[EMAIL] token=[KEY] card=[CARD] ok=200
```

## Approach

The semantics are exactly three sequential passes, each on the previous
pass's output, equivalent to these global regex replacements in order:

1. `/(sk|pk|mfk)_[A-Za-z0-9_-]{12,}/g` → `[KEY]`
2. `/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g` → `[EMAIL]`
3. `/\b(?:\d{4}[- ]?){3}\d{4}\b/g` → `[CARD]`

The implementation just makes each pass fast:

- **latin1 I/O.** The file is read and written as latin1, which maps
  each byte to the code point of the same value, so decode/encode
  round-trips exactly. Every character class in the patterns is
  ASCII-only and `\b` is ASCII word-boundary semantics; bytes ≥ 128
  decode to non-ASCII, non-word code points that match none of the
  classes — exactly how the raw bytes behave. So matching on the
  latin1 string finds the same spans as matching on the bytes, and
  untouched regions re-encode to the original bytes.
- **Keys: `k_`-anchored scan.** Every key match contains `k_` (`sk_`,
  `pk_`, `mfk_`), so `indexOf('k_')` visits every possible match and
  skips everything else. For each hit, the prefix (`s`/`p` before, or
  `mf` before) gives the only candidate start; a sticky (`y`) regex
  validates greedily from there. Hits are visited left to right and a
  candidate starting inside the previous match is skipped, so the
  scan makes the same leftmost, greedy choices as the global regex.
- **Emails: `@`-anchored scan.** Every email match has one `@`
  separating local part from domain, and the local part is greedy, so
  for each `@` (visited left to right) the only candidate start is
  the beginning of the maximal run of local-part characters
  `[A-Za-z0-9._%+-]` immediately to its left. That run is found by
  expanding left with a prebuilt `Uint8Array(256)` lookup table
  indexed by char code, then a sticky regex validates the domain
  greedily from the `@`. If the domain fails, no shorter local part
  could rescue this `@` (the domain would be the same), so scanning
  resumes after it — again the same leftmost, greedy result as the
  global regex, without trying every position in the file. This is
  the big win: the naive email regex backtracks over every word-like
  run in the log.
- **Cards: unrolled regex.** One global `replace` with each `{4}`
  unrolled into four literal `[0-9]` classes and `[- ]?` between
  groups, `\b` at both ends — identical matching, less counted-
  repetition overhead in the regex engine.
- **No-match passes return the input untouched.** Passes 1–2 rope-build
  the output with string concatenation only when a match is found; if
  nothing matches, the original string is returned as-is, so clean
  logs cost one scan and zero copying.

## Run

Node.js 22, standard library only:

```
node main.ts
```

Reads the single file `/input/<id>.in` and writes the redacted result
to `/output/<id>.out` (creating `/output` if needed).

## Testing and benchmarks

Correctness was verified byte-for-byte against a literal three-replace
reference implementation (the three global regexes above, applied in
order) on the public examples plus 20,000 randomized fragment-soup
fuzz cases built from tricky interactions: keys inside emails, an
email immediately followed by a card number, `a@b.co1`, a second `@`
in the same run, five card groups in a row, non-ASCII bytes next to
matches, and CRLF line endings. All outputs matched the reference
exactly.

Benchmarks (in-process, min of 30 runs, shared VM — relative numbers):

| Workload | Previous | This |
| --- | ---: | ---: |
| Practice log, 1.82 MB | 70.0 ms | 7.2 ms |
| Dense secrets, 1.8 MB | 22.2 ms | 7.2 ms |
| Tricky near-misses, 1.1 MB | 17.3 ms | 7.8 ms |
| Access log, 2.0 MB | 4.4 ms | 1.8 ms |

The email pass alone on the practice log drops from 63.6 ms with the
global regex to 1.2 ms with the `@`-anchored scan — that single change
is most of the speedup.

## License

MIT
