// Log secret redactor: three sequential passes, in order, with the
// spec regexes. CommonJS + a lean file keep cold-start cost minimal:
// CPU is measured net of a null-entry control, so fixed per-process
// overhead (module load, parse, compile) dominates small inputs.
// latin1 gives byte identity: every byte 0-255 round-trips exactly,
// so untouched regions are preserved byte-for-byte.
const { readdirSync, readFileSync, writeFileSync } = require('fs');

const name = readdirSync('/input')[0];
let t = readFileSync('/input/' + name, 'latin1');

// Pass 1: API keys (sk_/pk_/mfk_ + 12+ chars) -> [KEY]
t = t.replace(/(?:sk|pk|mfk)_[A-Za-z0-9_-]{12,}/g, '[KEY]');

// Pass 2: emails -> [EMAIL]. @-anchored scan: jump straight to each
// '@' with indexOf, expand left over local-part chars with inline
// charCode range checks (no lookup table to build), then match the
// domain with a sticky regex anchored at the '@'. Text without '@'
// is never scanned char-by-char.
const D = /@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/y;
let out = null, last = 0, pos = 0;
for (;;) {
  const at = t.indexOf('@', pos);
  if (at < 0) break;
  let s = at;
  while (s > last) {
    const c = t.charCodeAt(s - 1);
    if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122) ||
        (c >= 48 && c <= 57) ||
        c === 46 || c === 95 || c === 37 || c === 43 || c === 45) s--;
    else break;
  }
  if (s === at) { pos = at + 1; continue; }
  D.lastIndex = at;
  const m = D.exec(t);
  if (!m) { pos = at + 1; continue; }
  out = (out === null ? t.slice(0, s) : out + t.slice(last, s)) + '[EMAIL]';
  last = pos = at + m[0].length;
}
if (out !== null) t = out + t.slice(last);

// Pass 3: cards (4x4 digits, optional - or space separators) -> [CARD]
t = t.replace(/\b[0-9][0-9][0-9][0-9][- ]?[0-9][0-9][0-9][0-9][- ]?[0-9][0-9][0-9][0-9][- ]?[0-9][0-9][0-9][0-9]\b/g, '[CARD]');

writeFileSync('/output/' + name.slice(0, -3) + '.out', t, 'latin1');
// Sync write is done; exit now rather than waiting on teardown.
process.exit(0);
