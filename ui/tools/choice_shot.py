# #1299: 390 px shots of the 友誼賽 choice chips (打序 / 打法, ui/choice_box.js) and the 勝率 / 安打 bars on guild.html as the GitHub Pages
# mirror draws it (ui/sample-api.js SAMPLE_GUILD, SAMPLE_ODDS; served like ui/tools/friendly_shot.py, nothing else is fetched).
# python3 ui/tools/choice_shot.py REPO OUT_PREFIX [W]  ->  OUT_PREFIX-<state>-<W>.png per state below; each state clicks its chips
# by text, waits for the bars to repaint, then shoots the chips + bars block. On the mirror the odds table is the fixed SAMPLE_ODDS,
# so 打法 does not move the bars there (the phone's odds worker recomputes per preset); 打序 does (安打 is the slot he plays).
import sys, os, asyncio, mimetypes, json
from playwright.async_api import async_playwright
REPO, PREFIX = sys.argv[1], sys.argv[2]
W = int(sys.argv[3]) if len(sys.argv) > 3 else 390
HOST = 'http://cloudball.github.io/'
STATES = [('default', []), ('top', ['1-2棒', '積極']), ('bottom', ['6-9棒', '耐心'])]

async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch()
    pg = await b.new_page(viewport={'width': W, 'height': 844}, device_scale_factor=2); errs, out = [], []
    pg.on('pageerror', lambda e: errs.append(str(e)[:160]))
    async def route(r):
      u = r.request.url
      if not u.startswith(HOST): return await r.abort()
      f = os.path.join(REPO, u[len(HOST):].split('?')[0].split('#')[0] or 'index.html')
      if not os.path.isfile(f): return await r.fulfill(status=404)
      return await r.fulfill(path=f, content_type=mimetypes.guess_type(f)[0] or 'application/octet-stream')
    await pg.route('**/*', route)
    await pg.goto(HOST + 'guild.html')
    box = pg.locator('div.practice.versus')
    await box.locator('.choice-bars').wait_for(timeout=60000)
    for name, clicks in STATES:
      for t in clicks:
        await box.locator('div.choice button.chip', has_text=t).click()
      await box.locator('.choice-bars').wait_for(timeout=60000)
      await pg.wait_for_timeout(300)
      ch, bars = box.locator('div.choice'), box.locator('.choice-bars')
      await ch.scroll_into_view_if_needed()
      a, c = await ch.bounding_box(), await bars.bounding_box(); sy = await pg.evaluate('scrollY')
      y = a['y'] + sy - 8; clip = {'x': 0, 'y': y, 'width': W, 'height': c['y'] + sy + c['height'] + 8 - y}
      f = f'{PREFIX}-{name}-{W}.png'
      await pg.screenshot(path=f, clip=clip, full_page=True)
      pressed = await box.locator('div.choice button.chip[aria-pressed="true"]').all_inner_texts()
      out.append({'out': f, 'pressed': pressed, 'bars': (await bars.inner_text()).replace('\n', ' ')})
    print(json.dumps({'shots': out, 'errs': errs[:4]}, ensure_ascii=False), flush=True)
    await b.close()
asyncio.run(main())
