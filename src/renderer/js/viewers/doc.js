import { UserError, el, domController } from '../util.js';

// Legacy binary .doc: text is extracted in the main process (word-extractor). Formatting is NOT preserved.
export async function render(file, viewer, ctx) {
  let text;
  try {
    ({ text } = await window.api.readDocText(file.path));
  } catch (e) {
    if (String(e && e.message).includes('DOC_NOT_ON_ANDROID')) throw new UserError('Old binary .doc files can only be shown in DocuView for Windows and Linux. Open the file in a word processor and save it as .docx, then open it here.');
    throw new UserError('This legacy .doc file could not be read. It may be encrypted or damaged. Try opening it in Word and saving it as .docx.');
  }
  ctx.notice('Legacy .doc files are shown as plain text only. Save as .docx to see formatting, tables and images.');
  const host = el('div', 'doc-host');
  const paper = el('div', 'paper rtf-body');
  text.split(/\r?\n/).forEach((line) => {
    const p = el('p');
    p.textContent = line;
    if (!line) p.innerHTML = '<br>';
    paper.append(p);
  });
  host.append(paper);
  viewer.append(host);
  return domController(viewer, host, { reflow: true });
}
