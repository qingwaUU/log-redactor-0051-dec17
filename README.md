# Log Secret Redactor — mask API keys, emails, and card numbers

[![make.fun · u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f](https://make.fun/badge/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f.svg)](https://make.fun/bounty/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f)
[![rank](https://make.fun/badge/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f/qingwaUU/log-redactor-0051-dec17/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f)
[![reward](https://make.fun/badge/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f/qingwaUU/log-redactor-0051-dec17/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f)

Reads the single `<id>.in` file in `/input`, masks secrets/PII, and writes
`/output/<id>.out`. Output is byte-for-byte identical to the input except for
the replacements below — line endings (LF or CRLF), a missing final newline,
and non-ASCII text are all preserved exactly.

Example:

```
user=alice@example.com token=sk_live_abcdefghijklmnop card=4532-1111-2222-3333 ok=200
```
becomes
```
user=[EMAIL] token=[KEY] card=[CARD] ok=200
```

## Approach

Exactly three global regex replace passes over the whole text, in this order
(order matters: earlier replacements feed later passes):

1. `/(sk|pk|mfk)_[A-Za-z0-9_-]{12,}/g` → `[KEY]`
2. `/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g` → `[EMAIL]`
3. `/\b(?:\d{4}[- ]?){3}\d{4}\b/g` → `[CARD]`

Two trigger guards skip a pass when it provably cannot match: the key pass
only runs if the text contains `_`, the email pass only if it contains `@`.
`String.includes` is a memchr-speed scan (~0.04 ms over 2 MB when absent,
~free when the trigger appears early), while the email pass costs ~29 ms per
2 MB even when there is nothing to replace — so the guard is a large win on
logs without emails and negligible overhead otherwise.

### Why latin1 instead of UTF-8

The file is read and written as `latin1`, not UTF-8, skipping decode/encode
of the whole log. This is provably byte-identical for this task:

- latin1 maps every byte 0–255 to the code point of the same value and back,
  so the round trip is exact for any byte sequence.
- Every character class in the three patterns is ASCII-only, so no match can
  ever include a byte ≥ 128.
- Without the `u` flag, JS `\w`/`\b`/`\d` are ASCII-defined
  (`\w` = `[A-Za-z0-9_]`), so every byte ≥ 128 is a non-word character —
  exactly like every decoded non-ASCII character (including surrogate halves
  of astral characters) behaves under the same patterns. Boundary and
  adjacency behaviour is therefore identical.
- The replacements are pure ASCII.

So running the three passes on the latin1 view produces exactly the bytes
that running them on the UTF-8-decoded text and re-encoding would.

## Run

Node.js 22+, standard library only, no network:

```
node main.ts
```

It reads the only file in `/input` (`<id>.in`) and writes `/output/<id>.out`,
creating `/output` if needed.

## Testing and benchmarks

Verified against a literal UTF-8 three-replace reference implementation with
byte-for-byte (`Buffer.equals`) comparison — 175 checks, all passing:

- All spec examples (matches starting inside words, greedy/backtracking
  cases like `a@b.co1` → `[EMAIL]1`, pass-interaction cases like
  `john.sk_abcdefghijklmnop@corp.com` → `john.[KEY]@corp.com`, ASCII `\b`
  behaviour next to `é`, mixed card separators, …).
- Near-misses: short keys, `SK_`/`Pk_` case variants, `bob@localhost`,
  `a@b.c`, `@handle`, `bob@[10.0.0.1]`, 15/17-digit numbers,
  `4532.1111.2222.3333`, double gaps, digits glued to letters/underscores,
  UUIDs, phone numbers.
- CRLF, empty lines, no trailing newline, non-ASCII/emoji adjacent to
  matches and straddling 64 KiB boundaries.
- 40 seeded randomized logs (~7.9 MiB total) mixing secrets, near-misses,
  and non-ASCII text.
- End-to-end runs of `node main.ts` through real `/input` → `/output`,
  checking filename mapping and byte-exactness (including an empty file).

Benchmarks (generated logs, median of 5 in-process runs, shared/throttled
VM — treat as relative, not absolute):

| Corpus | latin1 (this) | literal UTF-8 |
| --- | ---: | ---: |
| 2 MB dense (secret per line, non-ASCII) | 28.9 ms | 37.3 ms |
| 4 MiB dense | 59.1 ms | 92.3 ms |
| 2 MB sparse (pure ASCII) | 30.9 ms | 31.3 ms |
| 4 MiB sparse (pure ASCII) | 65.7 ms | 66.5 ms |

Per-pass profile at 2 MB: email ≈ 29 ms, card ≈ 3.5 ms, key ≈ 0.5–2.3 ms.
With the `@` guard, a 2 MB log containing no `@` drops from ~32.8 ms to
~3.8 ms total. Full `node main.ts` wall time on the 2 MB dense log
(including Node startup) was ~180 ms median on the same throttled VM.

## License

MIT — see [LICENSE](LICENSE).
