# #1633 part 7: shot of the 我的 (or 首頁) 今晚 / 上一場 / 成長 tiles when tonight's lock is out, on index.html as the GitHub Pages mirror draws it
# (ui/sample-api.js sample player in the sample guild 樣本球團, served with place 'second' so he holds a 球團 seat). Today's lock file is replaced by one
# that pairs 樣本球團 with a system guild and lists the sample player among its members (IN=1) or leaves him out (IN=0), so the 今晚 tile says
# 在今晚名單 / 不在今晚名單 (ui/site/me_summary.js inLock). Static files only, no network.
# python3 ui/tools/me_lock_shot.py REPO ui/me-sum-in-390.png 390 1 me   (TAB = me | home)
import sys, os, asyncio, mimetypes, json, datetime
from playwright.async_api import async_playwright
REPO, OUT = sys.argv[1], sys.argv[2]
W = int(sys.argv[3]) if len(sys.argv) > 3 else 390
IN = (sys.argv[4] if len(sys.argv) > 4 else '1') == '1'
TAB = sys.argv[5] if len(sys.argv) > 5 else 'me'
HOST = 'http://cloudball.github.io/'
TODAY = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=8)).strftime('%Y-%m-%d')   # the page's taipeiDay
ME, MINE, OPP = '樣本・林小風', 'sample0guild', 'sys-macaques'

def lock_body():
  member = lambda name: {'leader': False, 'coach': False, 'player': {'name': name, 'kind': 'bat', 'ovr': 58, 'pos': 'SS'}}
  names = [ME, '樣本・陳大雲'] if IN else ['樣本・陳大雲', '樣本・王小雷']
  return json.dumps({'date': TODAY, 'commit': 'shot', 'round': 1, 'pairs': [{'home': MINE, 'away': OPP}],
    'guilds': [{'id': MINE, 'name': '樣本球團', 'base': 'pheasants', 'settings': None, 'sp': 0, 'members': [member(n) for n in names]},
               {'id': OPP, 'name': '高雄煞氣獼猴', 'base': 'macaques', 'settings': None, 'sp': 0, 'members': []}]}, ensure_ascii=False)

async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch()
    pg = await b.new_page(viewport={'width': W, 'height': 844}, device_scale_factor=2); errs, missing = [], []
    pg.on('pageerror', lambda e: errs.append(str(e)[:160]))
    async def route(r):
      u = r.request.url
      if not u.startswith(HOST): return await r.abort()
      rel = u[len(HOST):].split('?')[0].split('#')[0] or 'index.html'
      if rel == f'league/site/guilds/lock-{TODAY}.json':
        return await r.fulfill(status=200, content_type='application/json', body=lock_body())
      f = os.path.join(REPO, rel)
      if not os.path.isfile(f): missing.append(u); return await r.fulfill(status=404)
      if rel.startswith('ui/sample-api.js'):
        t = open(f, encoding='utf8').read().replace("pos, hand: 'R', age: 21, place: 'free' }", "pos, hand: 'R', age: 21, place: 'second' }", 1)
        return await r.fulfill(status=200, content_type='text/javascript', body=t)
      return await r.fulfill(path=f, content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')
    await pg.route('**/*', route)
    await pg.goto(HOST + 'index.html#me'); await pg.locator('.me-sum').wait_for(timeout=60000)
    if TAB == 'home':   # on the real site 我的 writes the 球團 copy after a live GET /api/guild; the mirror's sample answer is not live, so the copy is put in by hand
      await pg.evaluate("([g, pid]) => { const id = localStorage.getItem('cloudball.myPlayerId') || pid; localStorage.setItem('cloudball.myGuild', JSON.stringify({ ...g, pid: id })); }", [{'id': MINE, 'name': '樣本球團', 'lead': True}, 'sample-1'])
      await pg.goto(HOST + 'index.html#home'); await pg.reload(); await pg.locator('.me-sum').wait_for(timeout=60000)
    await pg.wait_for_timeout(500)
    s = pg.locator('.me-sum'); await s.scroll_into_view_if_needed()
    await s.screenshot(path=OUT)
    print(json.dumps({'out': OUT, 'today': TODAY, 'tiles': await s.inner_text(), 'errs': errs[:4], 'missing': missing[:6]}, ensure_ascii=False), flush=True)
    await b.close()
asyncio.run(main())
