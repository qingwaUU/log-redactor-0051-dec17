// Fast log secret redactor: mask API keys, emails, and card numbers.
//
// Semantics are exactly three sequential passes, each on the previous
// pass's output, equivalent to these global replacements in order:
//   1. /(sk|pk|mfk)_[A-Za-z0-9_-]{12,}/g            -> '[KEY]'
//   2. /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g -> '[EMAIL]'
//   3. /\b(?:\d{4}[- ]?){3}\d{4}\b/g                -> '[CARD]'
// Passes 1-2 are implemented as anchored scans (below) and pass 3 with
// an unrolled regex, purely for speed; the output is byte-for-byte the
// same, including CRLF, a missing final newline, and non-ASCII bytes.
//
// Why latin1 is byte-identical: latin1 maps each byte to the code point
// of the same value, so decoding and re-encoding round-trips exactly.
// Every character class in the three patterns is ASCII-only, and \b is
// ASCII word-boundary semantics in JS regexes. Bytes >= 128 decode to
// non-ASCII code points, which are non-word characters and match none
// of the classes -- exactly how the raw bytes behave. So matching on
// the latin1 string gives the same spans as matching on the bytes, and
// untouched regions re-encode to the original bytes.
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';

// Local-part characters for emails: [A-Za-z0-9._%+-]
const LOCAL = new Uint8Array(256);
for (let c = 65; c <= 90; c++) LOCAL[c] = 1; // A-Z
for (let c = 97; c <= 122; c++) LOCAL[c] = 1; // a-z
for (let c = 48; c <= 57; c++) LOCAL[c] = 1; // 0-9
for (const ch of '._%+-') LOCAL[ch.charCodeAt(0)] = 1;

const KEY_RE = /(?:sk|pk|mfk)_[A-Za-z0-9_-]{12,}/y;
const DOMAIN_RE = /@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/y;
// Card pattern with each {4} unrolled into four literal [0-9] classes.
const CARD_RE =
  /\b[0-9][0-9][0-9][0-9][- ]?[0-9][0-9][0-9][0-9][- ]?[0-9][0-9][0-9][0-9][- ]?[0-9][0-9][0-9][0-9]\b/g;

// Pass 1: keys, anchored on 'k_'. Every key match contains 'k_' (sk_,
// pk_, mfk_), so indexOf('k_') visits every possible match and nothing
// else can match. Hits are visited left to right; a candidate that
// starts before the end of the previous match is skipped, and the
// sticky regex validates greedily from the candidate start -- the same
// leftmost, greedy choices the global regex makes. Output is rope-built
// (string concatenation) and the input is returned untouched when
// nothing matches.
function redactKeys(text) {
  let out = null;
  let last = 0;
  let pos = 0;
  for (;;) {
    const k = text.indexOf('k_', pos);
    if (k === -1) break;
    let s;
    const before = k > 0 ? text[k - 1] : '';
    if (before === 's' || before === 'p') {
      s = k - 1;
    } else if (before === 'f' && k > 1 && text[k - 2] === 'm') {
      s = k - 2;
    } else {
      pos = k + 2;
      continue;
    }
    if (s < last) {
      pos = k + 2;
      continue;
    }
    KEY_RE.lastIndex = s;
    const m = KEY_RE.exec(text);
    if (m === null) {
      pos = k + 2;
      continue;
    }
    out = (out === null ? text.slice(0, s) : out + text.slice(last, s)) + '[KEY]';
    last = pos = s + m[0].length;
  }
  return out === null ? text : out + text.slice(last);
}

// Pass 2: emails, anchored on '@'. Every email match contains exactly
// one '@' that separates local part from domain, and the global regex
// is greedy in the local part, so for each '@' (visited left to right)
// the only candidate start is the beginning of the maximal run of
// local-part characters immediately left of it. Expanding left with a
// lookup table finds that start directly instead of trying every
// position. The sticky domain regex then validates greedily from the
// '@', giving the same match extent as the global regex; on failure no
// later start for this '@' could match either (a shorter local part
// leaves the same domain), so scanning resumes after the '@'. Matches
// never overlap the previous one because expansion stops at `last` and
// scanning resumes at the end of each match.
function redactEmails(text) {
  let out = null;
  let last = 0;
  let pos = 0;
  for (;;) {
    const at = text.indexOf('@', pos);
    if (at === -1) break;
    let s = at;
    while (s > last && LOCAL[text.charCodeAt(s - 1)]) s--;
    if (s === at) {
      pos = at + 1;
      continue;
    }
    DOMAIN_RE.lastIndex = at;
    const m = DOMAIN_RE.exec(text);
    if (m === null) {
      pos = at + 1;
      continue;
    }
    out = (out === null ? text.slice(0, s) : out + text.slice(last, s)) + '[EMAIL]';
    last = pos = at + m[0].length;
  }
  return out === null ? text : out + text.slice(last);
}

// Pass 3: card numbers. A single global replace with the unrolled
// pattern; unrolling {4} into literal [0-9] classes avoids counted-
// repetition overhead in the regex engine while matching identically
// (same \b anchors, same optional [- ] separators between groups).
function redactCards(text) {
  return text.replace(CARD_RE, '[CARD]');
}

const name = readdirSync('/input')[0];
let text = readFileSync('/input/' + name, 'latin1');
text = redactCards(redactEmails(redactKeys(text)));
const outPath = '/output/' + name.slice(0, -3) + '.out';
try {
  writeFileSync(outPath, text, 'latin1');
} catch {
  mkdirSync('/output', { recursive: true });
  writeFileSync(outPath, text, 'latin1');
}
