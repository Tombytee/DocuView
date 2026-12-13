// "Send feedback" dialog. The report is built by lib/feedback.js; this file only handles the screen.
import { TYPES, buildReport, issueUrl, diagnosticsText, sizeLabel, EMAIL, mailtoUrl, gmailUrl, mailText } from './lib/feedback.js';

const HINTS = {
  bug: { title: 'Short summary, for example "PDF is blurry after zooming"', msg: 'What did you do, what happened, and what did you expect to happen?\nThe more detail, the faster it gets fixed.' },
  idea: { title: 'Your idea in a few words', msg: 'What would you like DocuView to do? Why would it help you?' },
  feedback: { title: 'What is this about?', msg: 'Tell us what you like, what annoys you, or what could be better.' },
  question: { title: 'Your question in a few words', msg: 'What would you like to know?' },
};
const LABELS = { bug: 'What went wrong?', idea: 'Describe your idea', feedback: 'Your feedback', question: 'Your question' };

export function initFeedback({ api, $, settings, saveSettings, toast, getFile }) {
  const dlg = $('#feedback-dialog');
  const typeRadios = [...dlg.querySelectorAll('input[name="fb-type"]')];
  const inTitle = $('#fb-title-in'), inMsg = $('#fb-msg'), chkDiag = $('#fb-diag'), chkFile = $('#fb-file'), fileRow = $('#fb-file-row');
  const err = $('#fb-err'), pre = $('#fb-pre');
  let diag = null, ctx = { error: '', file: null }, last = null, lastMode = 'github';

  const currentType = () => (typeRadios.find((r) => r.checked) || {}).value || 'bug';
  const fileInfo = () => (ctx.file && chkFile.checked ? { ext: ctx.file.ext, sizeLabel: sizeLabel(ctx.file.size) } : null);
  const report = () => buildReport({ type: currentType(), title: inTitle.value, message: inMsg.value, diag, includeDiag: chkDiag.checked, file: fileInfo(), error: ctx.error });

  function saveDraft() {
    settings.fbDraft = { type: currentType(), title: inTitle.value, message: inMsg.value };
    saveSettings();
  }
  function clearDraft() { delete settings.fbDraft; saveSettings(); }

  function refresh() {
    const t = currentType();
    inTitle.placeholder = HINTS[t].title; inMsg.placeholder = HINTS[t].msg;
    $('#fb-msg-label').textContent = LABELS[t];
    const r = report();
    pre.textContent = `Title: ${r.title}\n\n${r.body.replace(/^### /gm, '').replace(/^_|_$/gm, '')}`;
    err.hidden = true;
    saveDraft();
  }

  function show(compose) { $('#fb-compose').hidden = !compose; $('#fb-done').hidden = compose; }

  async function open(opts = {}) {
    if (!diag) { try { diag = await api.feedback.diag(); } catch { diag = { version: api.appVersion, os: api.platform }; } }
    const d = settings.fbDraft || {};
    const type = opts.type || d.type || 'feedback';
    ctx = { error: opts.error || '', file: opts.file || null };
    typeRadios.forEach((r) => { r.checked = r.value === type; });
    // A draft is restored only when the user did not come from a specific place (for example the error screen).
    const fresh = !!(opts.title || opts.message || opts.error);
    inTitle.value = fresh ? (opts.title || '') : (d.title || '');
    inMsg.value = fresh ? (opts.message || '') : (d.message || '');
    diag = { ...diag, theme: document.documentElement.dataset.theme || '' };
    fileRow.hidden = !ctx.file; chkFile.checked = true;
    show(true); refresh();
    if (!dlg.open) dlg.showModal();
    (opts.message ? inMsg : (type === 'bug' || !inMsg.value ? inMsg : inTitle)).focus({ preventScroll: true });
    if (opts.message) { inMsg.setSelectionRange(inMsg.value.length, inMsg.value.length); }
  }

  async function copy(text) {
    let ok = false;
    try { ok = await api.feedback.copy(text); } catch { /* try below */ }
    if (!ok) { try { await navigator.clipboard.writeText(text); ok = true; } catch { /* ignore */ } }
    return ok;
  }
  const fullText = (r) => `${r.title}\n\n${r.body}`;
  const flash = (btn, ok) => {
    const lbl = btn.querySelector('span'), use = btn.querySelector('use'), old = [lbl.textContent, use.getAttribute('href')];
    lbl.textContent = ok ? 'Copied' : 'Select and copy'; use.setAttribute('href', ok ? '#i-check' : '#i-copy');
    clearTimeout(btn._t); btn._t = setTimeout(() => { lbl.textContent = old[0]; use.setAttribute('href', old[1]); }, 1800);
  };

  function validate() {
    const msg = inMsg.value.trim();
    if (msg.length < 5) { err.textContent = currentType() === 'question' ? 'Please type your question first.' : 'Please write a few words about it first.'; err.hidden = false; inMsg.focus(); return false; }
    return true;
  }

  async function send(mode = 'github') {
    if (!validate()) return;
    const r = report(); last = r; lastMode = mode;
    const done = $('#fb-done');
    let opened = false, truncated = false;
    if (mode === 'mail') {
      const m = mailtoUrl(r); truncated = m.truncated;
      // The full report is always copied for email: it is the safety net if no mail app is set up.
      await copy(`To: ${EMAIL}\nSubject: DocuView: ${r.title}\n\n${mailText(r)}`);
      try { opened = await api.feedback.mail(m.url); } catch { /* handled below */ }
    } else {
      const g = issueUrl(r); truncated = g.truncated;
      if (truncated) await copy(fullText(r));
      try { opened = await api.feedback.open(g.url); } catch { /* handled below */ }
    }
    clearDraft();
    show(false);
    done.dataset.mode = mode;
    $('#fb-done-title').textContent = opened ? 'Almost there' : (mode === 'mail' ? 'Could not open an email app' : 'Could not open your browser');
    if (mode === 'mail') {
      $('#fb-done-text').textContent = opened
        ? 'Your report was also copied to the clipboard, in case your email app does not show it.'
        : `No problem. Your report was copied to the clipboard. Open Gmail below, or paste it into any email to ${EMAIL}.`;
      done.classList.remove('fb-failed');
    } else {
      $('#fb-done-text').textContent = opened
        ? (truncated ? 'Your report was long, so the full text was also copied to your clipboard. Paste it into the GitHub page if something looks cut off.' : 'One last step to send it:')
        : 'No problem. Your report was copied to the clipboard instead. Open github.com/Tombytee/DocuView/issues/new in any browser and paste it there, or use Send by email.';
      if (!opened) await copy(fullText(r));
      done.classList.toggle('fb-failed', !opened);
    }
    $('#b-fb-done').focus({ preventScroll: true });
  }

  $('#fb-form').addEventListener('submit', (e) => { e.preventDefault(); send('github'); });
  $('#b-fb-mail').addEventListener('click', () => send('mail'));
  typeRadios.forEach((r) => r.addEventListener('change', refresh));
  [inTitle, inMsg, chkDiag, chkFile].forEach((n) => n.addEventListener('input', refresh));
  $('#b-fb-cancel').addEventListener('click', () => dlg.close());
  $('#b-fb-done').addEventListener('click', () => dlg.close());
  $('#b-fb-copy').addEventListener('click', async () => { if (!validate()) return; flash($('#b-fb-copy'), await copy(fullText(report()))); });
  $('#b-fb-copy2').addEventListener('click', async () => { flash($('#b-fb-copy2'), await copy(fullText(last || report()))); });
  $('#b-fb-reopen').addEventListener('click', async () => {
    const r = last || report();
    const ok = lastMode === 'mail' ? await api.feedback.mail(mailtoUrl(r).url) : await api.feedback.open(issueUrl(r).url);
    if (!ok) toast('Could not open it. Use Copy report instead.');
  });
  $('#b-fb-gmail').addEventListener('click', async () => {
    const r = last || report();
    const ok = await api.feedback.mail(gmailUrl(r).url);
    if (!ok) toast('Could not open your browser. Use Copy report instead.');
  });
  $('#b-fb-addr').addEventListener('click', async () => flash($('#b-fb-addr'), await copy(EMAIL)));
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  dlg.querySelectorAll('[data-url]').forEach((b) => b.addEventListener('click', () => api.openExternal(b.dataset.url)));

  document.querySelectorAll('[data-feedback]').forEach((b) => b.addEventListener('click', () => open({ type: b.dataset.feedback || undefined, file: null })));
  return { open, diagnosticsText };
}
