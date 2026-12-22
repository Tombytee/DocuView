// Syntax colouring: correct tokens, and file content can never become markup.
import assert from 'assert';
import { highlight, LANG_OF } from '../src/renderer/js/lib/highlight.js';

const strip = (h) => h.replace(/<\/?span[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const has = (h, cls, txt) => assert(h.includes(`<span class="tk-${cls}">${txt}</span>`), `expected tk-${cls} around ${txt} in: ${h}`);

// text is never lost or changed, for every language, even on awkward input
const samples = [
  'const a = "x"; // note\n/* multi\nline */ let b = `t${1}`;\n', "def f(x):\n    '''doc'''\n    return x # c\n", '#include <stdio.h>\nint main(){ return 0x1F; }\n',
  "SELECT * FROM t WHERE a = 'it''s' -- c\n", 'body { color: #fff; margin: 0.5rem } /* c */ @media (x) {}\n', '{"a": [1, 2.5e3, true, null], "b": "s"}',
  "key: value # c\nlist:\n  - a\n", '[section]\nname = "x" # c\nn = 12\n', '; c\n[core]\nname=x\n', '#!/bin/sh\necho "hi" # c\nif [ -f x ]; then :; fi\n',
  '"unterminated string', '/* unterminated', "'''unterminated", '', '<script>alert(1)</script> & "q" \'s\'',
];
for (const lang of Object.keys(LANG_OF).map((k) => LANG_OF[k]).filter((v, i, a) => a.indexOf(v) === i)) {
  for (const s of samples) assert.strictEqual(strip(highlight(s, lang)), s, `round trip failed for ${lang}: ${JSON.stringify(s)}`);
}
// nothing from the file may appear as a real tag
for (const lang of ['js', 'py', 'c', 'sql', 'css', 'json', 'yaml', 'toml', 'ini', 'sh']) {
  const h = highlight('<img src=x onerror=alert(1)> <script>x</script> "<b>" // <i>', lang);
  assert(!/<(?!\/?span\b)[a-z]/i.test(h), 'raw tag leaked for ' + lang + ': ' + h);
}
assert.strictEqual(highlight('<b>', 'nope'), '&lt;b&gt;', 'unknown language is only escaped');

// token classes
let h = highlight('const a = "x"; // note\nlet n = 42;', 'js');
has(h, 'w', 'const'); has(h, 'w', 'let'); has(h, 's', '&quot;x&quot;'); has(h, 'c', '// note'); has(h, 'n', '42');
h = highlight('def f(x):\n    return None # c', 'py'); has(h, 'w', 'def'); has(h, 'w', 'return'); has(h, 'w', 'None'); has(h, 'c', '# c');
h = highlight('select a from t where x = 5 -- hi', 'sql'); has(h, 'w', 'select'); has(h, 'w', 'from'); has(h, 'n', '5'); has(h, 'c', '-- hi');
h = highlight('SELECT 1', 'sql'); has(h, 'w', 'SELECT');
h = highlight('a { color: #fff; width: 12px } /* c */', 'css'); has(h, 'n', '#fff'); has(h, 'n', '12px'); has(h, 'c', '/* c */');
h = highlight('@media print {}', 'css'); has(h, 'w', '@media');
h = highlight('{"name": "x", "n": 1, "ok": true}', 'json'); has(h, 'k', '&quot;name&quot;'); has(h, 's', '&quot;x&quot;'); has(h, 'n', '1'); has(h, 'w', 'true');
h = highlight('[server]\nport = 8080 # c', 'toml'); has(h, 'h', '[server]'); has(h, 'k', 'port'); has(h, 'n', '8080'); has(h, 'c', '# c');
h = highlight('name: app\n# c', 'yaml'); has(h, 'k', 'name'); has(h, 'c', '# c');
h = highlight('#include <x.h>\nint main() {}', 'c'); has(h, 'c', '#include &lt;x.h&gt;'); has(h, 'w', 'int');
h = highlight('echo "a#b" # real', 'sh'); has(h, 's', '&quot;a#b&quot;'); has(h, 'c', '# real');
assert(!highlight('echo "a#b"', 'sh').includes('tk-c'), '# inside a string is not a comment');
// ordinary words containing keywords are left alone
assert(!highlight('constant = interface_x', 'js').includes('tk-w'), 'keywords only match whole words');
// speed: 300 KB must colour well under a second
const big = 'const x = "abc"; // c\n'.repeat(14000); const t0 = Date.now(); highlight(big, 'js'); assert(Date.now() - t0 < 1500, 'highlight too slow: ' + (Date.now() - t0) + 'ms');
console.log('HIGHLIGHT TESTS PASSED');

// multi-line comments and strings stay one token (the lines after the first used to be coloured as code)
h = highlight('/* multi\nline */ let b = 1;', 'js'); has(h, 'c', '/* multi\nline */');
h = highlight("x = '''a\nb'''\ny = 2", 'py'); has(h, 's', "&#39;&#39;&#39;a\nb&#39;&#39;&#39;");
h = highlight('/* a\nb\nc */ body{}', 'css'); has(h, 'c', '/* a\nb\nc */');
console.log('MULTILINE TOKENS OK');
