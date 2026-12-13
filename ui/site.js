/* The one place that decides production vs dev, by host name (no build step, no second HTML file).
 * Classic script, loaded in <head> of play.html before anything paints. Result: window.SITE.dev and
 * <html data-site="dev|production">. Everything that is a development tool carries class "dev-only" and
 * is hidden by a CSS rule on data-site="production"; render/game.js reads SITE.dev for the few texts it writes.
 * Dev = localhost, a file opened from disk, and every subdomain of the Pages project (dev branch, previews).
 * Mirror (#1141) = the free GitHub Pages copy (`*.github.io`): dev tools visible like dev, pages that need /api draw sample data
 * (ui/sample-api.js) and a one-line bar says so. Cloudflare hosts and cloudball.org never get it.
 * Anything else, including an unknown or future custom domain, is production: the safe side for visitors.
 * tests/site.check.mjs runs this file for sample host names and checks index.html. */
(function () {
  var PAGES = 'cloudball-3uy.pages.dev';
  var h = String((typeof location !== 'undefined' && location.hostname) || '').toLowerCase().replace(/^\[|\]$/g, '');
  var dev = h === '' || h === 'localhost' || h === '127.0.0.1' || h === '::1' || h.slice(-(PAGES.length + 1)) === '.' + PAGES;
  var mirror = !dev && h.slice(-10) === '.github.io';
  var site = { dev: dev || mirror, name: mirror ? 'mirror' : dev ? 'dev' : 'production' };
  globalThis.SITE = site;
  try { document.documentElement.dataset.site = site.name; } catch (e) { /* no DOM: nothing to mark */ }
  if (mirror) try {
    var bar = function () {
      if (document.getElementById('mirrorBar')) return;
      var b = document.createElement('p'); b.id = 'mirrorBar'; b.setAttribute('role', 'note');
      b.textContent = '預覽站：畫面是最新的 dev，資料是假的，按鈕不會存。';
      b.style.cssText = 'margin:0;padding:6px 12px;background:#2b2412;color:#f3d98b;font:13px/1.4 sans-serif;text-align:center';
      document.body.insertBefore(b, document.body.firstChild);
    };
    if (document.body) bar(); else document.addEventListener('DOMContentLoaded', bar);
  } catch (e) { /* no DOM: no bar */ }
})();
