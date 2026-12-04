import { esc } from '../util.js';

const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml', webp: 'image/webp' };

function parseXml(str) {
  const d = new DOMParser().parseFromString(str, 'application/xml');
  if (d.getElementsByTagName('parsererror').length) throw new Error('Invalid XML');
  return d;
}

function readStyles(doc, out) {
  for (const s of doc.getElementsByTagName('style:style')) {
    const name = s.getAttribute('style:name');
    if (!name) continue;
    const tp = s.getElementsByTagName('style:text-properties')[0];
    const pp = s.getElementsByTagName('style:paragraph-properties')[0];
    const own = { parent: s.getAttribute('style:parent-style-name') };
    if (tp) {
      if (tp.getAttribute('fo:font-weight') === 'bold') own.b = 1;
      if (tp.getAttribute('fo:font-style') === 'italic') own.i = 1;
      const u = tp.getAttribute('style:text-underline-style');
      if (u && u !== 'none') own.u = 1;
      const col = tp.getAttribute('fo:color');
      if (col && /^#[0-9a-f]{6}$/i.test(col)) own.color = col;
      const fs = tp.getAttribute('fo:font-size');
      if (fs && fs.endsWith('pt')) own.size = fs;
    }
    if (pp) {
      const a = pp.getAttribute('fo:text-align');
      if (a === 'center' || a === 'end' || a === 'right' || a === 'justify') own.align = a === 'end' ? 'right' : a;
    }
    out[name] = own;
  }
}

function resolved(styles, name, depth = 0) {
  const s = styles[name];
  if (!s || depth > 8) return {};
  return { ...(s.parent ? resolved(styles, s.parent, depth + 1) : {}), ...s };
}

function css(st) {
  const c = [];
  if (st.b) c.push('font-weight:bold');
  if (st.i) c.push('font-style:italic');
  if (st.u) c.push('text-decoration:underline');
  if (st.color) c.push(`color:${st.color}`);
  if (st.size) c.push(`font-size:${st.size}`);
  if (st.align) c.push(`text-align:${st.align}`);
  return c.length ? ` style="${c.join(';')}"` : '';
}

/** Converts an .odt package (JSZip instance) into HTML. Approximate: no page layout. */
export async function odtToHtml(zip, urls) {
  const cf = zip.file('content.xml');
  if (!cf) throw new Error('Not an ODT file');
  const doc = parseXml(await cf.async('string'));
  const styles = {};
  const sf = zip.file('styles.xml');
  if (sf) { try { readStyles(parseXml(await sf.async('string')), styles); } catch { /* ignore */ } }
  readStyles(doc, styles);

  const ordered = {};
  for (const ls of doc.getElementsByTagName('text:list-style')) {
    ordered[ls.getAttribute('style:name')] = !!ls.getElementsByTagName('text:list-level-style-number')[0];
  }

  const images = {};
  for (const im of doc.getElementsByTagName('draw:image')) {
    const href = im.getAttribute('xlink:href');
    if (!href || /^https?:/i.test(href) || images[href] !== undefined) continue;
    const f = zip.file(href);
    if (!f) { images[href] = null; continue; }
    const data = await f.async('uint8array');
    const url = URL.createObjectURL(new Blob([data], { type: MIME[href.split('.').pop().toLowerCase()] || 'image/png' }));
    urls.push(url);
    images[href] = url;
  }

  const kids = (n) => Array.from(n.childNodes).map(walk).join('');
  function walk(n) {
    if (n.nodeType === 3) return esc(n.nodeValue);
    if (n.nodeType !== 1) return '';
    switch (n.tagName) {
      case 'text:h': {
        const lvl = Math.min(6, Math.max(1, parseInt(n.getAttribute('text:outline-level') || '1', 10)));
        return `<h${lvl}${css(resolved(styles, n.getAttribute('text:style-name')))}>${kids(n)}</h${lvl}>`;
      }
      case 'text:p':
        return `<p${css(resolved(styles, n.getAttribute('text:style-name')))}>${kids(n) || '<br>'}</p>`;
      case 'text:span': {
        const st = css({ ...resolved(styles, n.getAttribute('text:style-name')), align: '' });
        return st ? `<span${st}>${kids(n)}</span>` : kids(n);
      }
      case 'text:a': {
        const href = n.getAttribute('xlink:href') || '';
        return /^(https?:|mailto:)/i.test(href) ? `<a href="${esc(href)}">${kids(n)}</a>` : kids(n);
      }
      case 'text:s': return '&nbsp;'.repeat(parseInt(n.getAttribute('text:c') || '1', 10));
      case 'text:tab': return '&emsp;';
      case 'text:line-break': return '<br>';
      case 'text:list': {
        const tag = ordered[n.getAttribute('text:style-name')] ? 'ol' : 'ul';
        return `<${tag}>${kids(n)}</${tag}>`;
      }
      case 'text:list-item': return `<li>${kids(n)}</li>`;
      case 'text:note': return '<sup>*</sup>';
      case 'draw:frame': {
        const im = n.getElementsByTagName('draw:image')[0];
        if (im) {
          const url = images[im.getAttribute('xlink:href')];
          return url ? `<img src="${url}" alt="">` : '';
        }
        return kids(n);
      }
      case 'table:table': return `<table>${kids(n)}</table>`;
      case 'table:table-header-rows': case 'table:table-rows': return kids(n);
      case 'table:table-row': return `<tr>${kids(n)}</tr>`;
      case 'table:table-cell': {
        const cs = n.getAttribute('table:number-columns-spanned');
        const rs = n.getAttribute('table:number-rows-spanned');
        const attrs = (cs ? ` colspan="${+cs}"` : '') + (rs ? ` rowspan="${+rs}"` : '');
        const inner = kids(n);
        const rep = inner ? Math.min(parseInt(n.getAttribute('table:number-columns-repeated') || '1', 10), 50) : 1;
        return `<td${attrs}>${inner}</td>`.repeat(rep);
      }
      case 'table:covered-table-cell': case 'table:table-column': case 'text:soft-page-break':
      case 'text:sequence-decls': case 'text:tracked-changes': case 'office:forms':
        return '';
      default: return kids(n);
    }
  }
  const body = doc.getElementsByTagName('office:text')[0];
  if (!body) throw new Error('No text body');
  return kids(body);
}
