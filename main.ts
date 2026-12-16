// Log secret redactor.
//
// Semantics: exactly three sequential passes, each applied to the output
// of the previous pass, equivalent to these global regex replacements
// performed in this order:
//   1. /(sk|pk|mfk)_[A-Za-z0-9_-]{12,}/g          -> '[KEY]'
//   2. /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g -> '[EMAIL]'
//   3. /\b(?:\d{4}[- ]?){3}\d{4}\b/g              -> '[CARD]'
// Order is part of the spec: a key embedded in an email-like string is
// masked first, which can destroy the email match around it; cards see
// the text only after keys/emails are replaced. Everything outside a
// match is preserved byte-for-byte (CRLF, missing final newline,
// non-ASCII bytes).
//
// Byte identity via latin1: latin1 maps each byte to the code point of
// the same value, so decode/encode round-trips every byte exactly
// (UTF-8 would mangle/reject invalid sequences). Safe for matching
// because all pattern classes are ASCII-only and JS \b is an ASCII
// word boundary: bytes >= 128 are non-word and match no class, exactly
// like the raw bytes.
//
// Cold-start design: the program runs exactly once per test in a fresh
// process, so minimizing JS-level loop work and regex compilations
// matters more than warm throughput. Keys/cards use single native
// global replaces (scan inside the regex engine), guarded by includes()
// so a pattern is not even compiled when it cannot match. The exception
// is email, whose global regex tries its local-part class at nearly
// every position -- the dominant cost -- so it uses an @-anchored scan.

import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';

// Pass 2 helper: mask emails with an @-anchored scan.
//
// Why exact: every email contains one separating '@', and the maximal
// local-part run left of it is the only candidate start -- precisely
// where the global regex's leftmost match begins (greedy '+' over the
// local class cannot cross a non-local character). The sticky domain
// regex applies the original domain pattern, greedy/backtracking and
// all (e.g. stopping before the digit in "a@b.co1"), anchored at '@'.
// On failure scanning resumes after the '@', as the global regex would;
// bounding expansion by `last` prevents overlap. Matches and extents
// are thus identical to the global replace. Why anchored: indexOf('@')
// jumps candidate to candidate natively, while the global regex tries
// the local class at nearly every offset -- the dominant cost.
function redactEmails(text) {
  // Local-part lookup [A-Za-z0-9._%+-]: a flat Uint8Array makes the
  // leftward scan one indexed load per character (latin1 keeps every
  // code point within 0..255).
  const LOCAL = new Uint8Array(256);
  for (let c = 65; c <= 90; c++) LOCAL[c] = 1;   // A-Z
  for (let c = 97; c <= 122; c++) LOCAL[c] = 1;  // a-z
  for (let c = 48; c <= 57; c++) LOCAL[c] = 1;   // 0-9
  for (const ch of '._%+-') LOCAL[ch.charCodeAt(0)] = 1;
  // Sticky (y) domain pattern: exec() matches only at lastIndex ('@').
  const DOMAIN_RE = /@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/y;

  let out = null; // rope-built output; null until the first match
  let last = 0;   // end of the last emitted match in `text`
  let pos = 0;    // search cursor for the next '@'
  for (;;) {
    const at = text.indexOf('@', pos);
    if (at === -1) break;
    // Expand left over the maximal local run, never crossing `last`.
    let s = at;
    while (s > last && LOCAL[text.charCodeAt(s - 1)]) s--;
    if (s === at) { pos = at + 1; continue; } // empty local part
    DOMAIN_RE.lastIndex = at;
    const m = DOMAIN_RE.exec(text);
    if (m === null) { pos = at + 1; continue; } // no valid domain
    // Emit untouched text before the match, then the mask; untouched
    // spans are sliced (copied) exactly once.
    out = (out === null ? text.slice(0, s) : out + text.slice(last, s)) + '[EMAIL]';
    last = pos = at + m[0].length;
  }
  return out === null ? text : out + text.slice(last); // no match: original
}

// Exactly one input file sits in /input, named '<id>.in'.
const name = readdirSync('/input')[0];
let text = readFileSync('/input/' + name, 'latin1');

// Pass 1 (keys): one native global replace; the non-capturing group
// matches the spec's (sk|pk|mfk) without recording a capture. A
// JS-level anchored candidate loop costs more cold-start CPU than it
// saves versus the native scan. The includes('k_') guard (every key
// prefix ends in 'k_') skips compiling the pattern when none can occur.
if (text.includes('k_')) {
  text = text.replace(/(?:sk|pk|mfk)_[A-Za-z0-9_-]{12,}/g, '[KEY]');
}

// Pass 2 (emails): includes('@') guard skips scan + table/regex setup.
if (text.includes('@')) {
  text = redactEmails(text);
}

// Pass 3 (cards): native global replace with {4} unrolled into
// explicit [0-9] classes, avoiding counted-repetition overhead with
// identical matching (\d is [0-9]; separators and \b unchanged).
text = text.replace(/\b[0-9][0-9][0-9][0-9][- ]?[0-9][0-9][0-9][0-9][- ]?[0-9][0-9][0-9][0-9][- ]?[0-9][0-9][0-9][0-9]\b/g, '[CARD]');

// Write result; create /output only if the first attempt fails.
const outPath = '/output/' + name.slice(0, -3) + '.out';
try {
  writeFileSync(outPath, text, 'latin1');
} catch {
  mkdirSync('/output', { recursive: true });
  writeFileSync(outPath, text, 'latin1');
}

// Output is already flushed by the synchronous write; exiting directly
// skips runtime teardown that would count against the timed run.
process.exit(0);
