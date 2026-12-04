import { rtfToHtml } from '../src/renderer/js/lib/rtf-convert.js';
import { parseDelimited, detectDelimiter } from '../src/renderer/js/lib/csv.js';
import assert from 'node:assert';
const BS='\\';
const rtf = ['{'+BS+'rtf1'+BS+'ansi'+BS+'ansicpg1252{'+BS+'fonttbl{'+BS+'f0 Arial;}}{'+BS+'colortbl;'+BS+'red255'+BS+'green0'+BS+'blue0;}'+BS+'pard'+BS+'qc'+BS+'b Hello'+BS+'b0  World'+BS+'par',
 BS+'pard '+BS+'cf1'+BS+'i red italic'+BS+'i0'+BS+'cf0  caf'+BS+"'e9 "+BS+'u8364?'+BS+'emdash x'+BS+'par',
 '{'+BS+'trowd'+BS+'intbl A'+BS+'cell B'+BS+'cell'+BS+'row}',
 BS+'pard after table'+BS+'par}'].join('\n');
const {html} = rtfToHtml(rtf);
console.log(html);
assert(html.includes('<b>Hello</b>')); assert(html.includes('text-align:center'));
assert(html.includes('café')); assert(html.includes('€')); assert(!html.includes('Arial'));
assert(html.includes('color:rgb(255,0,0)')); assert(html.includes('<table><tr><td>A</td><td>B</td></tr></table>'));
assert.deepStrictEqual(parseDelimited('a,"b,1","c ""q"""\n1,2,3\r\n4,5,6'), [['a','b,1','c "q"'],['1','2','3'],['4','5','6']]);
assert.equal(detectDelimiter('a;b;c\n1;2;3'), ';');
console.log('ALL TESTS PASSED');
