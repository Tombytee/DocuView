// Small, dependency-free syntax colouring for source and config files.
// It only ever produces escaped text inside <span class="tk-..."> elements, so file content can never inject markup.
const WORDS = (s) => s.split(/\s+/).filter(Boolean);
const JS = 'async await break case catch class const continue debugger default delete do else export extends finally for from function if import in instanceof let new of return static super switch this throw try typeof var void while with yield true false null undefined';
const C = 'auto break case char const continue default do double else enum extern float for goto if inline int long register return short signed sizeof static struct switch typedef union unsigned void volatile while NULL true false';

const LANGS = {
  js: { kw: WORDS(JS), c: ['\\/\\/[^\\n]*', '\\/\\*[\\s\\S]*?(?:\\*\\/|(?![\\s\\S]))'], s: ['"(?:\\\\.|[^"\\\\\\n])*"?', "'(?:\\\\.|[^'\\\\\\n])*'?", '`(?:\\\\[\\s\\S]|[^`\\\\])*`?'] },
  ts: { kw: WORDS(JS + ' interface type enum implements namespace declare readonly abstract public private protected as is keyof'), c: ['\\/\\/[^\\n]*', '\\/\\*[\\s\\S]*?(?:\\*\\/|(?![\\s\\S]))'], s: ['"(?:\\\\.|[^"\\\\\\n])*"?', "'(?:\\\\.|[^'\\\\\\n])*'?", '`(?:\\\\[\\s\\S]|[^`\\\\])*`?'] },
  py: { kw: WORDS('and as assert async await break class continue def del elif else except finally for from global if import in is lambda None nonlocal not or pass raise return try while with yield True False self'), c: ['#[^\\n]*'], s: ['"""[\\s\\S]*?(?:"""|(?![\\s\\S]))', "'''[\\s\\S]*?(?:'''|(?![\\s\\S]))", '"(?:\\\\.|[^"\\\\\\n])*"?', "'(?:\\\\.|[^'\\\\\\n])*'?"] },
  c: { kw: WORDS(C), c: ['\\/\\/[^\\n]*', '\\/\\*[\\s\\S]*?(?:\\*\\/|(?![\\s\\S]))', '^[ \\t]*#[^\\n]*'], s: ['"(?:\\\\.|[^"\\\\\\n])*"?', "'(?:\\\\.|[^'\\\\\\n])*'?"] },
  cpp: { kw: WORDS(C + ' bool catch class delete namespace new nullptr operator private protected public template this throw try typename using virtual override final constexpr'), c: ['\\/\\/[^\\n]*', '\\/\\*[\\s\\S]*?(?:\\*\\/|(?![\\s\\S]))', '^[ \\t]*#[^\\n]*'], s: ['"(?:\\\\.|[^"\\\\\\n])*"?', "'(?:\\\\.|[^'\\\\\\n])*'?"] },
  sh: { kw: WORDS('if then else elif fi for while until do done case esac in function select return exit export local readonly echo cd set unset source alias'), c: ['(?:^|(?<=\\s))#[^\\n]*'], s: ['"(?:\\\\.|[^"\\\\])*"?', "'[^']*'?"] },
  sql: { kw: WORDS('select from where and or not insert into values update set delete create table alter drop index view join inner left right outer full on group by order having limit offset as distinct union all null is in like between exists case when then else end primary key foreign references default unique check constraint begin commit rollback'), ci: true, c: ['--[^\\n]*', '\\/\\*[\\s\\S]*?(?:\\*\\/|(?![\\s\\S]))'], s: ["'(?:''|[^'])*'?", '"(?:""|[^"])*"?'] },
  css: { kw: [], c: ['\\/\\*[\\s\\S]*?(?:\\*\\/|(?![\\s\\S]))'], s: ['"(?:\\\\.|[^"\\\\\\n])*"?', "'(?:\\\\.|[^'\\\\\\n])*'?"], at: true, color: true },
  json: { kw: ['true', 'false', 'null'], c: [], s: ['"(?:\\\\.|[^"\\\\\\n])*"?'], keyStr: true },
  yaml: { kw: ['true', 'false', 'null', 'yes', 'no'], c: ['(?:^|(?<=\\s))#[^\\n]*'], s: ['"(?:\\\\.|[^"\\\\\\n])*"?', "'(?:''|[^'\\n])*'?"], key: '^[ \\t-]*[\\w.\\-/]+(?=[ \\t]*:(?:\\s|$))' },
  toml: { kw: ['true', 'false'], c: ['#[^\\n]*'], s: ['"""[\\s\\S]*?(?:"""|(?![\\s\\S]))', '"(?:\\\\.|[^"\\\\\\n])*"?', "'[^'\\n]*'?"], section: '^[ \\t]*\\[[^\\]\\n]*\\]', key: '^[ \\t]*[\\w.\\-]+(?=[ \\t]*=)' },
  ini: { kw: [], c: ['^[ \\t]*[;#][^\\n]*'], s: [], section: '^[ \\t]*\\[[^\\]\\n]*\\]', key: '^[ \\t]*[\\w.\\- ]+?(?=[ \\t]*=)' },
};
LANGS.yml = LANGS.yaml;

const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cache = new Map();

function build(lang) {
  if (cache.has(lang)) return cache.get(lang);
  const L = LANGS[lang];
  // Order matters: earlier alternatives win at the same position. Group number -> token class.
  const parts = []; const cls = [];
  const add = (src, c) => { parts.push('(' + src + ')'); cls.push(c); };
  for (const p of L.c) add(p, 'c');
  if (L.keyStr) add('"(?:\\\\.|[^"\\\\\\n])*"(?=[ \\t]*:)', 'k');
  for (const p of L.s) add(p, 's');
  if (L.section) add(L.section, 'h');
  if (L.key) add(L.key, 'k');
  if (L.at) add('@[\\w-]+', 'w');
  if (L.color) add('#[0-9a-fA-F]{3,8}\\b', 'n');
  if (L.kw.length) add('\\b(?:' + L.kw.join('|') + ')\\b', 'w');
  add('\\b0[xX][\\da-fA-F]+\\b|\\b\\d+(?:\\.\\d+)?(?:[eE][+-]?\\d+)?(?:px|em|rem|vh|vw|ms|s|deg|%)?(?![\\w])', 'n');
  const re = new RegExp(parts.join('|'), 'gm' + (L.ci ? 'i' : ''));
  const out = { re, cls };
  cache.set(lang, out);
  return out;
}

export const LANG_OF = { js: 'js', ts: 'ts', py: 'py', c: 'c', cpp: 'cpp', sh: 'sh', sql: 'sql', css: 'css', json: 'json', yml: 'yaml', yaml: 'yaml', toml: 'toml', ini: 'ini' };

/** @returns {string} HTML (every piece of the input is escaped) */
export function highlight(text, lang) {
  if (!LANGS[lang]) return esc(text);
  const { re, cls } = build(lang);
  re.lastIndex = 0;
  let out = ''; let last = 0; let m;
  while ((m = re.exec(text))) {
    if (m[0] === '') { re.lastIndex++; continue; }
    let g = 1; while (g < m.length && m[g] === undefined) g++;
    out += esc(text.slice(last, m.index)) + '<span class="tk-' + cls[g - 1] + '">' + esc(m[0]) + '</span>';
    last = m.index + m[0].length;
  }
  return out + esc(text.slice(last));
}
