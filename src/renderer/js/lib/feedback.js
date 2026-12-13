// Pure helpers for the "Send feedback" feature: build a GitHub issue from what the user typed.
// Nothing here touches the network or the disk, so it can be unit-tested in Node.
export const REPO = 'Tombytee/DocuView';
export const ISSUE_BASE = `https://github.com/${REPO}/issues/new`;
export const MAX_URL = 7000; // GitHub rejects very long URLs (about 8 KB), so stay well below that

export const TYPES = {
  bug: { label: 'Bug', prefix: '[Bug]', labels: 'bug', heading: 'What happened?' },
  idea: { label: 'Suggestion', prefix: '[Suggestion]', labels: 'enhancement', heading: 'Your idea' },
  feedback: { label: 'Feedback', prefix: '[Feedback]', labels: 'feedback', heading: 'Your feedback' },
  question: { label: 'Question', prefix: '[Question]', labels: 'question', heading: 'Your question' },
};

// Removes things that identify a person or a machine from text that was collected automatically (error messages etc.).
export function redact(text) {
  return String(text == null ? '' : text)
    .replace(/[A-Za-z]:\\(?:[^\\/:*?"<>|\r\n]+\\)*(?:[^\\/:*?"<>|\r\n]*?\.[A-Za-z0-9]{1,5}(?![A-Za-z0-9])|[^\s\\/:*?"<>|]*)/g, '<path>') // C:\Users\me\my file.pdf
    .replace(/\\\\[^\s\\]+\\[^\s]*/g, '<path>')                                                  // \\server\share\file
    .replace(/(^|[\s("'=])\/(?:home|Users|root|mnt|media|tmp|var|opt)\/(?:[^\/\s"')]+\/)*(?:[^\/\r\n]*?\.[A-Za-z0-9]{1,5}(?![A-Za-z0-9])|[^\s"')]*)/g, '$1<path>')
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '<email>')
    .replace(/file:\/\/\/?[^\s"')]*/gi, '<path>');
}

const clip = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

export function diagnosticsLines(d = {}, opts = {}) {
  const L = [];
  const app = [d.version ? `DocuView ${d.version}` : 'DocuView', d.install ? `(${d.install})` : ''].filter(Boolean).join(' ');
  L.push(['App', app]);
  const sys = [d.os, d.arch].filter(Boolean).join(', ');
  if (sys) L.push(['System', sys]);
  if (d.electron || d.chrome) L.push(['Engine', [d.electron && `Electron ${d.electron}`, d.chrome && `Chromium ${d.chrome}`].filter(Boolean).join(', ')]);
  if (d.theme) L.push(['Theme', d.theme]);
  if (d.language) L.push(['Language', d.language]);
  if (d.lowEnd) L.push(['Low-end mode', 'on']);
  if (opts.file && opts.file.ext) {
    // Only the file type and a rough size. Never the name, the folder or the content.
    L.push(['Open file type', '.' + String(opts.file.ext).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10) + (opts.file.sizeLabel ? `, ${opts.file.sizeLabel}` : '')]);
  }
  return L;
}
export const diagnosticsText = (d, opts) => diagnosticsLines(d, opts).map(([k, v]) => `${k}: ${v}`).join('\n');

export function sizeLabel(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 100 * 1024) return 'under 100 KB';
  if (bytes < 1024 * 1024) return 'under 1 MB';
  if (bytes < 10 * 1024 * 1024) return '1-10 MB';
  if (bytes < 100 * 1024 * 1024) return '10-100 MB';
  return 'over 100 MB';
}

export function buildReport({ type = 'bug', title = '', message = '', diag = null, includeDiag = true, file = null, error = '' } = {}) {
  const t = TYPES[type] || TYPES.bug;
  const msg = String(message).replace(/\r\n/g, '\n').trim();
  let ttl = String(title).replace(/\s+/g, ' ').trim();
  if (!ttl) ttl = clip((msg.split('\n').find((l) => l.trim()) || '').replace(/\s+/g, ' ').trim(), 70);
  if (!ttl) ttl = t.label;
  if (!ttl.toLowerCase().startsWith(t.prefix.toLowerCase())) ttl = `${t.prefix} ${ttl}`;
  ttl = clip(ttl, 120);
  const parts = [`### ${t.heading}`, msg || '_(no description)_'];
  if (error) parts.push('### Error shown by DocuView', '```', clip(redact(error), 600), '```');
  if (includeDiag && diag) parts.push('### Technical details', diagnosticsText(diag, { file }).split('\n').map((l) => `- ${l}`).join('\n'));
  parts.push('---', "_Sent from DocuView's feedback form._");
  return { type, title: ttl, body: parts.join('\n\n'), labels: t.labels };
}

export function issueUrl(report) {
  const cut = (b, n) => { let t = b.slice(0, n); if (/[\uD800-\uDBFF]$/.test(t)) t = t.slice(0, -1); return t; }; // never split an emoji in half
  const enc = (b) => `${ISSUE_BASE}?title=${encodeURIComponent(report.title)}&labels=${encodeURIComponent(report.labels)}&body=${encodeURIComponent(b)}`;
  let body = report.body, truncated = false, url = enc(body);
  if (url.length > MAX_URL) {
    truncated = true;
    const note = '\n\n_(The report was too long for a link, so it was shortened. The full text was copied to your clipboard: paste it here.)_';
    let lo = 0, hi = body.length;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (enc(cut(body, mid) + '…' + note).length <= MAX_URL) lo = mid; else hi = mid - 1; }
    body = cut(body, lo) + '…' + note;
    url = enc(body);
  }
  return { url, truncated };
}

// Checks used by the main process before it opens a link: only a "new issue" page of this repository.
export const isIssueUrl = (u) => typeof u === 'string' && u.length <= 8000 && u.startsWith(ISSUE_BASE + '?');

// ---- Email (for people without a GitHub account) ----
export const EMAIL = 'aiwebnix@gmail.com';
export const MAX_MAIL_URL = 1900;   // many mail apps (Outlook, Windows Mail) ignore longer mailto: links
export const MAX_GMAIL_URL = 6000;
const GMAIL_BASE = 'https://mail.google.com/mail/?view=cm&fs=1';

/** The report as plain text for an email (no Markdown symbols). */
export function mailText(report) {
  return report.body.replace(/^#{1,6} /gm, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/^_(.*)_$/gm, '$1').replace(/`/g, '').trim();
}
function fitMail(report, make, max) {
  const cut = (b, n) => { let t = b.slice(0, n); if (/[\uD800-\uDBFF]$/.test(t)) t = t.slice(0, -1); return t; };
  const note = '\n\n(Shortened: the full report was copied to your clipboard. Please paste it here.)';
  let body = mailText(report), truncated = false, url = make(body);
  if (url.length > max) {
    truncated = true;
    let lo = 0, hi = body.length;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (make(cut(body, mid) + '…' + note).length <= max) lo = mid; else hi = mid - 1; }
    body = cut(body, lo) + '…' + note; url = make(body);
  }
  return { url, truncated };
}
const crlf = (t) => t.replace(/\r?\n/g, '\r\n');
export const mailtoUrl = (report) => fitMail(report, (b) => `mailto:${EMAIL}?subject=${encodeURIComponent('DocuView: ' + report.title)}&body=${encodeURIComponent(crlf(b))}`, MAX_MAIL_URL);
export const gmailUrl = (report) => fitMail(report, (b) => `${GMAIL_BASE}&to=${encodeURIComponent(EMAIL)}&su=${encodeURIComponent('DocuView: ' + report.title)}&body=${encodeURIComponent(b)}`, MAX_GMAIL_URL);
export const isMailUrl = (u) => typeof u === 'string' && ((u.length <= MAX_MAIL_URL + 200 && u.startsWith(`mailto:${EMAIL}?`)) || (u.length <= MAX_GMAIL_URL + 200 && u.startsWith(`${GMAIL_BASE}&to=${encodeURIComponent(EMAIL)}&`)));
