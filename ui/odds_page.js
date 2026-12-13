/* Public 預測 formula page (odds.html, #1209; #1099 was folded into this ticket). Draws league/predict_text.js
 * predictSection(): the rule lines, one example row per PICK_PS probability (賠率, 猜中加, 長期平均, 大覺醒) and the
 * role table. Every number comes from league/predict.js through that module, never typed here (rules 10, 14).
 * oddsHtml(section) is pure (string in, string out) so tests/odds_page.check.mjs can run it without a DOM. */
import { predictSection } from '../league/predict_text.js';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pct = x => `${Math.round(x * 1000) / 10}%`;
const odds = x => `${Number(x.toFixed(2))}`;
const jk = x => `${Number((x * 100).toPrecision(3))}%`;

export function oddsHtml(s) {
  const rows = s.picks.map(r => `<tr><td class="num">${pct(r.p)}</td><td class="num">${odds(r.odds)}</td>`
    + `<td class="num">+${pct(r.hitAdd)}</td><td class="num">${pct(r.meanDay)}</td><td class="num">${jk(r.jk)}</td></tr>`).join('');
  const roles = s.roles.map(r => `<li>${esc(r.text)}</li>`).join('');
  return `<h2>${esc(s.title)}</h2>`
    + `<ul class="rules">${s.lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>`
    + `<h3>選項舉例</h3><div class="bwrap"><table class="box"><caption>不同機率的選項猜中時加多少</caption>`
    + `<thead><tr><th>選項機率 p</th><th>賠率</th><th>猜中加</th><th>長期平均</th><th>猜中時大覺醒機會</th></tr></thead>`
    + `<tbody>${rows}</tbody></table></div>`
    + `<h3>球團角色</h3><ul class="roles">${roles}</ul>`;
}

if (typeof document !== 'undefined') {
  const host = document.getElementById('formula');
  if (host) host.innerHTML = oddsHtml(predictSection());
}
