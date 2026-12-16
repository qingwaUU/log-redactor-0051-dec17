import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';

// latin1 view: every byte round-trips 1:1, all pattern classes are ASCII,
// and ASCII \b treats bytes >= 128 as non-word chars exactly like decoded
// non-ASCII chars do -- so this is byte-identical to UTF-8 processing
// without the decode/encode cost. Guards skip passes that cannot match.
const name = readdirSync('/input')[0];
let text = readFileSync('/input/' + name, 'latin1');
if (text.includes('_')) text = text.replace(/(sk|pk|mfk)_[A-Za-z0-9_-]{12,}/g, '[KEY]');
if (text.includes('@')) text = text.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[EMAIL]');
text = text.replace(/\b(?:\d{4}[- ]?){3}\d{4}\b/g, '[CARD]');
try {
  writeFileSync('/output/' + name.slice(0, -3) + '.out', text, 'latin1');
} catch {
  mkdirSync('/output', { recursive: true });
  writeFileSync('/output/' + name.slice(0, -3) + '.out', text, 'latin1');
}
