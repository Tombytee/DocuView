import { el, esc } from '../util.js';

const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml', webp: 'image/webp' };

function parseXml(str) {
  const d = new DOMParser().parseFromString(str, 'application/xml');
  if (d.getElementsByTagName('parsererror').length) throw new Error('Invalid XML');
  return d;
}

function resolve(base, target) {
  if (target.startsWith('/')) return target.slice(1);
  const parts = base.split('/');
  parts.pop();
  for (const seg of target.split('/')) {
    if (seg === '..') parts.pop();
    else if (seg !== '.') parts.push(seg);
  }
  return parts.join('/');
}

async function blobUrl(zip, path, urls) {
  const f = zip.file(path);
  if (!f) return null;
  const ext = path.split('.').pop().toLowerCase();
  const data = await f.async('uint8array');
  const url = URL.createObjectURL(new Blob([data], { type: MIME[ext] || 'application/octet-stream' }));
  urls.push(url);
  return url;
}

async function relsOf(zip, partPath) {
  const dir = partPath.slice(0, partPath.lastIndexOf('/') + 1);
  const f = zip.file(`${dir}_rels/${partPath.slice(dir.length)}.rels`);
  const map = {};
  if (!f) return map;
  const d = parseXml(await f.async('string'));
  for (const r of d.getElementsByTagName('Relationship')) map[r.getAttribute('Id')] = r.getAttribute('Target');
  return map;
}

/** Simplified PPTX reader: text, tables and pictures per slide (no exact layout). */
export async function parsePptx(zip, urls) {
  const presFile = zip.file('ppt/presentation.xml');
  if (!presFile) throw new Error('Not a PPTX file');
  const pres = parseXml(await presFile.async('string'));
  const rels = await relsOf(zip, 'ppt/presentation.xml');
  const slides = [];
  for (const id of pres.getElementsByTagName('p:sldId')) {
    const target = rels[id.getAttribute('r:id')];
    if (!target) continue;
    const path = resolve('ppt/presentation.xml', target);
    const f = zip.file(path);
    if (!f) continue;
    const doc = parseXml(await f.async('string'));
    const srels = await relsOf(zip, path);
    const items = [];
    const walk = async (node) => {
      for (const ch of Array.from(node.children)) {
        const tag = ch.tagName;
        if (tag === 'p:grpSp') await walk(ch);
        else if (tag === 'p:sp') {
          const ph = ch.getElementsByTagName('p:ph')[0];
          const type = ph ? ph.getAttribute('type') || '' : '';
          const paras = [];
          for (const p of ch.getElementsByTagName('a:p')) {
            let t = '';
            for (const x of p.getElementsByTagName('*')) {
              if (x.tagName === 'a:t') t += x.textContent;
              else if (x.tagName === 'a:br') t += '\n';
            }
            if (t.trim()) paras.push(t);
          }
          if (paras.length) items.push({ kind: /title/i.test(type) ? 'title' : 'text', paras });
        } else if (tag === 'p:pic') {
          const blip = ch.getElementsByTagName('a:blip')[0];
          const rid = blip && blip.getAttribute('r:embed');
          if (rid && srels[rid]) {
            const url = await blobUrl(zip, resolve(path, srels[rid]), urls);
            if (url) items.push({ kind: 'image', url });
          }
        } else if (tag === 'p:graphicFrame') {
          const tbl = ch.getElementsByTagName('a:tbl')[0];
          if (tbl) {
            const rows = Array.from(tbl.getElementsByTagName('a:tr')).map((tr) =>
              Array.from(tr.getElementsByTagName('a:tc')).map((tc) => Array.from(tc.getElementsByTagName('a:t')).map((t) => t.textContent).join('')));
            items.push({ kind: 'table', rows });
          }
        }
      }
    };
    const tree = doc.getElementsByTagName('p:spTree')[0];
    if (tree) await walk(tree);
    slides.push(items);
  }
  return slides;
}

/** Simplified ODP reader. */
export async function parseOdp(zip, urls) {
  const f = zip.file('content.xml');
  if (!f) throw new Error('Not an ODP file');
  const doc = parseXml(await f.async('string'));
  const slides = [];
  for (const page of doc.getElementsByTagName('draw:page')) {
    const items = [];
    for (const frame of page.getElementsByTagName('draw:frame')) {
      const img = frame.getElementsByTagName('draw:image')[0];
      if (img) {
        const href = img.getAttribute('xlink:href');
        if (href && !/^https?:/i.test(href)) {
          const url = await blobUrl(zip, href, urls);
          if (url) items.push({ kind: 'image', url });
        }
        continue;
      }
      const tbl = frame.getElementsByTagName('table:table')[0];
      if (tbl) {
        const rows = Array.from(tbl.getElementsByTagName('table:table-row')).map((tr) =>
          Array.from(tr.getElementsByTagName('table:table-cell')).map((tc) => tc.textContent));
        items.push({ kind: 'table', rows });
        continue;
      }
      const paras = [];
      for (const p of frame.getElementsByTagName('text:p')) if (p.textContent.trim()) paras.push(p.textContent);
      for (const p of frame.getElementsByTagName('text:h')) if (p.textContent.trim()) paras.push(p.textContent);
      if (paras.length) items.push({ kind: frame.getAttribute('presentation:class') === 'title' ? 'title' : 'text', paras });
    }
    slides.push(items);
  }
  return slides;
}

export function renderSlides(host, slides) {
  const cards = slides.map((items, idx) => {
    const card = el('div', 'slide-card');
    card.append(el('span', 'sn', String(idx + 1)));
    for (const it of items) {
      if (it.kind === 'title') card.append(el('h2', '', it.paras.map(esc).join('<br>')));
      else if (it.kind === 'text') for (const p of it.paras) card.append(el('p', '', esc(p).replace(/\n/g, '<br>')));
      else if (it.kind === 'image') {
        const img = el('img');
        img.src = it.url;
        img.style.cssText = 'max-width:100%;max-height:360px;display:block;margin:10px 0';
        card.append(img);
      } else if (it.kind === 'table') {
        card.append(el('table', 'odf-table', it.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')));
      }
    }
    if (!items.length) card.append(el('p', 'muted', '(No text or pictures on this slide)'));
    host.append(card);
    return card;
  });
  return cards;
}
