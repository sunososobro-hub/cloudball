/* Guard for #1449 F7: on a phone (< 900 px) the kit / cap / pose chips under the preview start folded, so the step's question
 * stays in the first screen; from 900 px they stay open. Runs makePreview against a fake host (the 3D never boots here).
 * Usage: node tests/preview_fold.check.mjs */
import { makePreview } from '../ui/agent-preview.js';
const problems = [];
const mk = () => ({ children: [], dataset: {}, attrs: {}, appendChild(c) { this.children.push(c); return c; }, setAttribute() {}, querySelectorAll() { return this.children; }, set textContent(v) { this._t = v; } });
function run(width) {
  const more = { open: true }, kit = mk();
  const map = { '.stage-more': more, '.stage-kit': kit };
  const host = { querySelector: s => map[s] || null, classList: { add() {} } };
  globalThis.matchMedia = q => ({ matches: q === '(max-width:899px)' && width < 900 });
  globalThis.document = { createElement: () => mk() };
  makePreview(host);
  return { open: more.open, chips: kit.children.length };
}
const phone = run(390), desk = run(1280);
if (phone.open !== false) problems.push('390 px: the kit chips are not folded');
if (desk.open !== true) problems.push('1280 px: the kit chips are folded');
if (!phone.chips || phone.chips !== desk.chips) problems.push(`chips built differ (${phone.chips} vs ${desk.chips}): folding must not drop a button`);
if (problems.length) { console.error('preview_fold FAIL\n- ' + problems.join('\n- ')); process.exit(1); }
console.log(`preview_fold ok (phone folded, desktop open, ${phone.chips} chips)`);
