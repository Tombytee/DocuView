// Feedback system checks: report building, privacy (no file names/paths), URL limits, and safe IPC in the main process.
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { redact, buildReport, issueUrl, isIssueUrl, sizeLabel, diagnosticsText, MAX_URL, ISSUE_BASE, TYPES } from '../src/renderer/js/lib/feedback.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

// --- redact: no paths, emails or file:// links survive
for (const s of ['C:\\Users\\Subham Kumar\\Documents\\Tax 2025.pdf', '\\\\srv\\share\\a.docx', '/home/subham/docs/secret report.pdf', 'file:///C:/Users/me/a.pdf']) {
  const r = redact(`failed to read ${s} badly`);
  assert(!/Subham|secret|Tax 2025|srv|C:|file:/.test(r), 'redacted: ' + r);
  assert(r.includes('<path>'), r);
}
assert.strictEqual(redact('mail me@x.com now'), 'mail <email> now');
assert.strictEqual(redact('plain text'), 'plain text');
assert.strictEqual(redact(null), '');

// --- buildReport
const diag = { version: '1.6.0', install: 'Installer', os: 'Windows_NT 10.0.22631', arch: 'x64', electron: '33.0.0', chrome: '130', theme: 'dark', language: 'en-US', lowEnd: true };
const r = buildReport({ type: 'bug', message: 'PDF is blurry\nwhen I zoom in', diag, includeDiag: true, file: { ext: 'PDF', sizeLabel: sizeLabel(2 * 1024 * 1024) }, error: 'Cannot read C:\\Users\\me\\Private Tax.pdf' });
assert.strictEqual(r.title, '[Bug] PDF is blurry');
assert(r.body.includes('DocuView 1.6.0 (Installer)') && r.body.includes('.pdf, 1-10 MB'));
assert(!/Private Tax|Users\\me/.test(r.body), 'file name never in report');
assert.strictEqual(r.labels, 'bug');
assert(!buildReport({ type: 'idea', message: 'x', diag, includeDiag: false }).body.includes('Technical details'), 'diagnostics are optional');
assert.strictEqual(buildReport({ type: 'question', title: '[Question] already', message: 'hi there' }).title, '[Question] already');
assert.strictEqual(buildReport({ type: 'nope', message: '' }).title, '[Bug] Bug');
for (const t of Object.keys(TYPES)) assert(buildReport({ type: t, message: 'hello world' }).title.startsWith(TYPES[t].prefix));
assert(!diagnosticsText(diag, { file: { ext: '../../etc' } }).includes('/'), 'file type is sanitised');
assert.strictEqual(sizeLabel(NaN), '');

// --- URL building and limits
const small = issueUrl(buildReport({ type: 'feedback', message: 'Love it! ünïcödé & symbols = ? #1', diag }));
assert(!small.truncated && isIssueUrl(small.url) && small.url.length < 2000);
const q = new URL(small.url);
assert.strictEqual(q.searchParams.get('labels'), 'feedback');
assert(q.searchParams.get('body').includes('ünïcödé & symbols = ? #1'), 'body survives encoding');
const big = issueUrl(buildReport({ type: 'bug', message: 'ü€😀 '.repeat(5000), diag }));
assert(big.truncated && big.url.length <= MAX_URL && isIssueUrl(big.url), 'long report is cut to a safe URL');
assert(new URL(big.url).searchParams.get('body').includes('copied to your clipboard'));

// --- isIssueUrl
assert(!isIssueUrl('https://evil.example/issues/new?x=1'));
assert(!isIssueUrl(ISSUE_BASE + '/../../x'));
assert(!isIssueUrl('https://github.com/Tombytee/DocuView/issues/new?' + 'a'.repeat(9000)));
assert(!isIssueUrl(null) && !isIssueUrl(42));
assert(isIssueUrl(ISSUE_BASE + '?title=a'));

// --- main process: only the safe channels, and they validate their input
const main = read('src/main/main.js'), pre = read('src/main/preload.js');
for (const ch of ['feedback:diag', 'feedback:open', 'feedback:copy']) { assert(main.includes(`'${ch}'`), ch + ' handler'); assert(pre.includes(`'${ch}'`), ch + ' exposed'); }
assert(main.includes("const ISSUE_BASE = 'https://github.com/Tombytee/DocuView/issues/new'") && /feedback:open[\s\S]{0,300}startsWith\(ISSUE_BASE \+ '\?'\)/.test(main), 'main re-checks the URL itself');
assert(/feedback:copy[\s\S]{0,200}30000/.test(main), 'copy size cap');
assert(!/feedback:open[\s\S]{0,400}(execFile|spawn|exec\()/.test(main), 'open uses shell.openExternal only');

// --- UI wiring
const html = read('src/renderer/index.html'), app = read('src/renderer/js/app.js');
for (const id of ['feedback-dialog', 'fb-form', 'fb-msg', 'b-fb-send', 'b-fb-copy', 'fb-done']) assert(html.includes(`id="${id}"`), id);
assert(html.includes('data-feedback="bug"') && html.includes('data-feedback="feedback"'));
assert(app.includes("'F1'") && app.includes('err-report'), 'F1 shortcut and error-screen button');
assert(!/file\.name/.test(app.slice(app.indexOf('err-report'), app.indexOf('err-report') + 800)), 'error report never reads the file name');
console.log('FEEDBACK TESTS PASSED');
