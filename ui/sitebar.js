/* One shared top bar for every light page (#1143 part 1): the 雲端職棒 mark (home) and the same nav pills as the front page.
 * Classic script, first thing in <body>: it writes the bar right where its own tag stands, so the page does not jump.
 * index.html draws the same pills itself (`#tabs`, ui/site-page.js); `NAV` below must keep the keys of `TABS` in ui/site-data.js
 * (tests/sitebar.check.mjs compares them). Style: `.sitebar` in ui/site-look.css. */
(function (root) {
  var NAV = [['home', '首頁'], ['teams', '球團'], ['games', '比賽影片'], ['me', '我的球員'], ['minors', '二軍'], ['fa', '自由市場']];
  function html(current) {
    return '<header class="sitebar"><a class="mark" href="index.html#home">雲端職棒</a>'
      + '<nav aria-label="雲端職棒">' + NAV.map(function (t) {
        return '<a href="index.html#' + t[0] + '"' + (t[0] === current ? ' aria-current="page"' : '') + '>' + t[1] + '</a>';
      }).join('') + '</nav></header>';
  }
  if (root.document && root.document.currentScript) root.document.currentScript.insertAdjacentHTML('beforebegin', html(root.document.currentScript.getAttribute('data-current') || ''));
  if (typeof module !== 'undefined') module.exports = { NAV: NAV, html: html };
})(typeof window !== 'undefined' ? window : globalThis);
