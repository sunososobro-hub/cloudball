/* render/park_looks/page.js: park.html (#1056), the park looks side by side for the owner. ?look=a|b1 (&cam=low|cf for B1).
 * A 原本 = play.html itself in a frame, under its entry card: the game hides every figure and drifts the camera over the empty park
 * (render/intro_cam.js) while the card is up; the card and the page chrome are only made invisible (the card stays "up"), so this is
 * the production park exactly, nothing copied. B1 混合 draws its own park with the same camera (render/park_looks/tour.js).
 * Owner 2026-11-30 09:02: the hybrid route; the stylized looks (low-poly, hand-painted) were dropped. */
const q = new URLSearchParams(location.search), look = q.get('look') === 'b1' ? 'b1' : 'a', cam = ['low', 'cf'].includes(q.get('cam')) ? q.get('cam') : '';
const ft = document.getElementById('ft'), hud = t => { ft.textContent = t; };
for (const a of document.querySelectorAll('#looks a[data-look]')) {
  a.href = `?look=${a.dataset.look}${cam && a.dataset.look !== 'a' ? '&cam=' + cam : ''}`; a.classList.toggle('on', a.dataset.look === look);
}
const camA = document.getElementById('cam'); camA.href = `?look=b1${cam === 'low' ? '' : '&cam=low'}`; camA.textContent = cam === 'low' ? '高空鏡頭' : 'B1 貼地鏡頭';
const camC = document.getElementById('camcf'); camC.href = `?look=b1${cam === 'cf' ? '' : '&cam=cf'}`; camC.textContent = cam === 'cf' ? '高空鏡頭' : 'B1 中外野鏡頭';
const HIDE_A = 'body *{visibility:hidden!important}#stage,#stage canvas{visibility:visible!important}';
if (look === 'a') {
  hud('載入原本的球場…');
  const f = document.createElement('iframe'); f.src = 'play.html'; f.title = 'A 原本'; document.body.appendChild(f);
  f.addEventListener('load', () => {
    const d = f.contentDocument, w = f.contentWindow, s = d.createElement('style'); s.textContent = HIDE_A; d.head.appendChild(s);
    const T = [], ready = () => { const b = d.getElementById('enter'); return !!b && !b.disabled; }; let last = 0, n = 0;  /* the entry button wakes after the warm-up (#125) */
    const loop = now => { if (last) { T.push(now - last); if (T.length > 60) T.shift(); } last = now;
      if (++n % 30 === 0) { const ms = T.reduce((a, b) => a + b, 0) / T.length; window.PARK_FT = { ms, frames: n, ready: ready() }; hud(ready() ? `每格 ${ms.toFixed(1)} ms` : '準備球場中…'); }
      w.requestAnimationFrame(loop); };
    w.requestAnimationFrame(loop);
  });
} else import('./look_b1.js').then(M => M.start(hud)).catch(e => { console.error(e); hud('這個瀏覽器畫不出來：' + e.message); });
