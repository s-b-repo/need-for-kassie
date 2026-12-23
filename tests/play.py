"""Run through browser.py. Requires Playwright and system Chromium.

Arguments pick the flows: solo [soweto] [short], roam, heat, story, peer [pairshot].
With none, solo, roam, heat and peer run. `all` adds the full story.
"""
from playwright.sync_api import sync_playwright
import json, os, sys
url = os.environ['KASSIE_HOST']
args = set(sys.argv[1:])
flows = args & {'solo', 'roam', 'heat', 'story', 'peer'} or {'solo', 'roam', 'heat', 'peer'}
if 'all' in args: flows = {'solo', 'roam', 'heat', 'story', 'peer'}
WALLET = 'need-for-kassie:wallet:1'
def rich(cash=5000000, owned=(0, 1, 2, 3, 4)):
    save = json.dumps({'cash': cash, 'earned': 0, 'spent': 0, 'owned': list(owned), 'paid': [], 'log': []})
    return 'localStorage[%s] ??= %s' % (json.dumps(WALLET), json.dumps(save))

# Drives a sprint from inside the page: follows the road, steers around KSS units, boosts on straights.
PILOT = """async (options) => {
  const { stopAt = Infinity, dodge = true } = options ?? {}
  const m = await import('/model.js')
  const held = new Set()
  const key = (code, on) => {
    if (held.has(code) === on) return
    on ? held.add(code) : held.delete(code)
    window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code }))
  }
  clearInterval(window.pilot)
  window.pilot = setInterval(() => {
    const s = window.kassieProbe()
    if (s.mode !== 'solo' || s.done || s.busted) {
      for (const code of [...held]) key(code, false)
      if (s.mode !== 'solo') clearInterval(window.pilot)
      return
    }
    const t = m.tracks[s.track]
    let want = m.bend(t, s.z) * 0.85 - s.x * 0.6
    if (dodge)
      for (const u of s.units) {
        const gap = u.z - s.z
        if (u.mode === 'block' && gap > 0 && gap < 60 && Math.abs(u.x - s.x) < 3.2)
          want = (s.x >= u.x ? 1 : -1) * (Math.abs(s.x) > 5 ? -1 : 1)
      }
    const stop = s.z >= stopAt
    key('KeyW', !stop)
    key('KeyS', stop)
    key('KeyD', want > 0.15)
    key('KeyA', want < -0.15)
    key('ShiftLeft', !stop && m.bend(t, s.z) === 0 && s.z > 60)
  }, 16)
}"""
# Stands in for the open world so the garage and story hooks can be checked without the map.
WORLD = """export async function openWorld(o) {
  const el = document.createElement('section')
  el.id = 'roam-world'
  el.style.cssText = 'background:#10283c;display:grid;place-items:center;font:italic 800 3rem Barlow'
  el.textContent = 'Stub world  /  ' + (o.mission ?? 'free roam') + '  /  car ' + o.build.vehicle
  document.querySelector('main').append(el)
  window.world = { mission: o.mission, race: o.race ?? null, vehicle: o.build.vehicle, sound: o.sound(), music: typeof o.music, audio: !!o.audio }
  window.leaveWorld = (completed) => {
    o.earn(250, 'Stub fares')
    el.remove()
    o.exit({ completed, earned: 250, seconds: 91.5 })
  }
}"""

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows'])
    def player(url=url, seed=None, world=None):
        ctx = browser.new_context(viewport={'width':1440,'height':810})
        if seed: ctx.add_init_script(seed)
        # The game is rated 18+ (public/rating.js): answer its age question before the page loads.
        ctx.add_init_script("localStorage.setItem('kassie-age', '18')")
        p = ctx.new_page()
        if world is not None:
            p.route('**/world.js', lambda r: r.fulfill(status=200, content_type='text/javascript', body=world) if world else r.fulfill(status=404, body=''))
        p.on('pageerror',lambda e: print('PAGE ERROR', e,flush=True))
        p.on('console',lambda m: print(m.text,flush=True) if m.type=='error' and 'world.js' not in m.text and '404' not in m.text else None)
        p.goto(url)
        p.wait_for_timeout(800)
        assert p.evaluate("() => { const ids = Array.from(document.querySelectorAll('[id]'), n=>n.id); return new Set(ids).size === ids.length }")
        p.click('#controls')
        p.wait_for_selector('#dialogContent .keys',timeout=3000)
        assert 'OpenStreetMap contributors' in p.inner_text('#dialogContent')
        p.click('#close')
        return p
    probe = lambda p: p.evaluate('kassieProbe()')
    cash = lambda p: probe(p)['cash']
    def finish(p):
        p.wait_for_selector('#again',timeout=145000)
        p.keyboard.up('w')
        content=p.locator('article').inner_text()
        print(content,flush=True)
        assert 'DNF' not in content
        return p.locator('article .row b').all_text_contents()

    if 'solo' in flows:
        soweto = 'soweto' in args
        # The Soweto run needs the hatchback, so that driver starts with enough to buy it.
        a = player(seed=rich(10000, [0]) if soweto else None, world=WORLD)
        snap = lambda name: a.screenshot(path=name+'.png')
        start = cash(a)
        assert start == (10000 if soweto else 40) and a.inner_text('#cash').replace(' ', ' ') == ('R10 000' if soweto else 'R40')
        # The menu music is on until it is turned off.
        assert a.get_attribute('#music','aria-pressed')=='true'
        a.click('#music')
        assert a.get_attribute('#music','aria-pressed')=='false'
        a.click('#music')
        snap('Garage')
        a.click('#lights')
        a.click('[aria-label="glow Hot pink"]')
        a.click('#tune')
        a.click('[aria-label="Engine"]')
        a.reload()
        a.click('#lights')
        a.wait_for_selector('[aria-label="glow Hot pink"].chosen')
        assert '238' in a.inner_text('#spec')
        a.click('#reset')
        for car, name in [(2,'Coupe'),(1,'Hatch'),(3,'Bakkie'),(4,'Rally')]:
            a.click('#car%d' % car)
            a.wait_for_timeout(350)
            snap(name)
            # A locked car is on show, with its price where the start button was.
            assert 'buy' in a.inner_text('#race').lower() and 'locked' in a.inner_text('#owner').lower()
        if not soweto:
            a.click('#race')
            a.wait_for_selector('#short')
            assert a.query_selector('#buy') is None
            a.click('#exit')
        a.click('#kss')
        for car, name in [(5,'Van'),(6,'Metro'),(7,'Ghost'),(8,'Patrol')]:
            a.click('#car%d' % car)
            a.wait_for_timeout(350)
            snap(name)
            assert 'view only' in a.inner_text('#race').lower() and 'kss' in a.inner_text('#name').lower()
        for group, cards in [('security', 3), ('ministerial', 3)]:
            a.click('#' + group)
            assert a.locator('.fleet-rail button').count() == cards
            assert 'view only' in a.inner_text('#race').lower()
        a.click('#race')
        assert a.is_visible('#garage') and a.is_hidden('#overlay')
        a.keyboard.press('Digit1')
        assert a.inner_text('#name').lower()=='vaya 16' and 'start race' in a.inner_text('#race').lower()
        if soweto:
            a.click('#car1')
            a.click('#race')
            a.click('#buy')
            assert cash(a) == 5500 and 'start race' in a.inner_text('#race').lower()
            a.reload()
            a.wait_for_selector('#car1[aria-pressed="true"]')
            assert cash(a) == 5500 and 'start race' in a.inner_text('#race').lower()
            a.click('#course')
            a.click('#track2')
        # Solo is the chosen course in the open world (world.js freewayRace with sprints.js); the stub world
        # records what it was asked for and pays its stub fare on the way out.
        paid = cash(a)
        a.click('#race')
        a.wait_for_selector('#roam-world', timeout=5000)
        track = 2 if soweto else 0
        race = a.evaluate('window.world.race')
        assert race == {'id': ['jozi-gold', 'jacaranda-run', 'soweto-rush'][track], 'track': track, 'heat': False}, race
        snap('SowetoWorld' if soweto else 'SoloWorld')
        a.evaluate('leaveWorld(true)')
        a.wait_for_selector('#roam-world', state='detached')
        a.wait_for_selector('#garage', state='visible')
        assert cash(a) == paid + 250
        a.click('#cash')
        assert 'Lifetime winnings' in a.inner_text('#dialogContent')
        a.click('#close')
        a.context.close()

    if 'roam' in flows:
        # Without the world module the garage says so and stays usable.
        a = player(world='')
        a.click('#roam')
        assert 'drive gauteng' in a.inner_text('#race').lower()
        a.click('#race')
        a.wait_for_selector('#reason')
        assert 'missing' in a.inner_text('#reason') and probe(a)['mode'] == 'garage'
        a.screenshot(path='NoMap.png')
        a.click('#close')
        assert a.is_visible('#garage')
        a.context.close()
        a = player(world=WORLD)
        a.click('#roam')
        a.click('#race')
        a.wait_for_selector('#roam-world')
        a.wait_for_function("() => document.getElementById('garage').hidden && document.getElementById('overlay').hidden")
        assert a.evaluate('world') == {'mission': None, 'race': None, 'vehicle': 0, 'sound': True, 'music': 'function', 'audio': True}
        # Esc belongs to the world while it is open. The shared sound toggle still works.
        a.keyboard.press('Escape')
        a.keyboard.press('m')
        assert a.is_visible('#roam-world') and probe(a)['mode'] == 'roam'
        a.evaluate('leaveWorld(true)')
        a.wait_for_selector('#garage:visible')
        assert cash(a) == 290 and probe(a)['mode'] == 'garage' and a.query_selector('#roam-world') is None
        a.context.close()

    if 'heat' in flows:
        a = player(seed=rich(), world=WORLD)
        a.click('#car2')
        a.click('#course')
        a.click('#heat')
        assert a.get_attribute('#heat', 'aria-pressed') == 'true' and '2 250' in a.inner_text('#track0').replace(' ', ' ')
        a.click('#track0')
        assert 'kss heat' in a.inner_text('#distance').lower()
        a.click('#race')
        a.wait_for_selector('#roam-world', timeout=5000)
        race = a.evaluate('window.world.race')
        assert race == {'id': 'jozi-gold', 'track': 0, 'heat': True}, race
        a.screenshot(path='Heat.png')
        a.context.close()

    if 'story' in flows:
        a = player(world=WORLD)
        title = lambda: a.inner_text('.sk-card h2').lower()
        # The saga (saga.js) opens each chapter with a scene and closes a won one with another, then
        # sometimes a choice: Esc skips a scene, Digit1 takes the first answer.
        story = lambda: a.evaluate('window.kassieStory ? window.kassieStory() : {}') or {}
        def start():
            a.click('#sk-play')
            a.wait_for_timeout(150)
            for _ in range(5):
                if story().get('screen') != 'scene': break
                a.keyboard.press('Escape')
                a.wait_for_timeout(150)
        def settle(timeout=150000):
            a.wait_for_function("() => ['scene', 'choice', 'result'].includes(window.kassieStory?.().screen)", timeout=timeout)
            for _ in range(40):
                screen = story().get('screen')
                if screen == 'scene': a.keyboard.press('Escape')
                elif screen == 'choice': a.keyboard.press('Digit1')
                else: break
                a.wait_for_timeout(150)
            a.wait_for_selector('#sk-next')
        def sprint():
            start()
            a.wait_for_selector('#drive:visible')
            a.evaluate(PILOT)
            settle()
        def fight(shot=None):
            start()
            a.wait_for_selector('#sk-arena')
            if shot: a.screenshot(path=shot)
            while story().get('screen') == 'fight' and not a.query_selector('#sk-next'):
                move = a.query_selector('#sk-move')
                prompt = move.text_content() if move else ''
                if '/' in prompt: a.keyboard.press(prompt.strip()[-1].lower())
                a.wait_for_timeout(90)
            settle()
        def drive(mission, vehicle):
            start()
            a.wait_for_selector('#roam-world')
            seen = a.evaluate('world')
            assert seen['mission'] == mission and seen['vehicle'] == vehicle, seen
            a.evaluate('leaveWorld(true)')
            settle()
        a.click('#story')
        a.wait_for_selector('#sk-play')
        assert title() == 'last forty rand' and a.inner_text('#sk-purse') == 'R0'
        # Act I's eight chapters, the first open; and the three act tabs, only Act I open.
        assert a.locator('.sk-sequence [data-stage]').count() == 8 and a.locator('.sk-sequence [data-stage][disabled]').count() == 7
        assert a.locator('.sk-sequence [data-act]').count() == 3 and a.locator('.sk-sequence [data-act][disabled]').count() == 2
        a.screenshot(path='Story.png')
        # A paused story sprint returns to its chapter, not to the garage.
        start()
        a.wait_for_selector('#drive:visible')
        a.keyboard.press('Escape')
        a.click('#exit')
        a.wait_for_selector('#sk-play')
        sprint()
        assert title() == 'chapter won' and cash(a) == 4840
        a.screenshot(path='StoryWin.png')
        # The first prize buys the hatchback, and the story uses the car on the garage floor.
        a.click('#sk-back')
        a.click('#car1')
        a.click('#race')
        a.click('#buy')
        assert cash(a) == 340 and probe(a)['mode'] == 'garage'
        a.screenshot(path='Bought.png')
        a.click('#story')
        fight('Fight.png')
        assert title() == 'chapter won'
        a.click('#sk-next')
        drive('rank-run', 0)
        assert title() == 'chapter won' and cash(a) == 340 + 9500 + 250
        a.click('#sk-next')
        sprint()
        assert probe(a)['car'] == 1 and title() == 'chapter won'
        a.click('#sk-next')
        drive('lose-tail', 1)
        a.click('#sk-next')
        assert title() == 'blue lights'
        start()
        a.wait_for_selector('#drive:visible')
        assert len(probe(a)['units']) == 5
        a.evaluate(PILOT)
        settle()
        assert title() == 'chapter won'
        a.click('#sk-next')
        fight()
        a.click('#sk-next')
        sprint()
        assert title() == 'chapter won'
        total = 40 - 4500 + 4800 + 9500 + 65000 + 80000 + 180000 + 3000000 + 500
        assert cash(a) == total, cash(a)
        # Act I is done: the saga goes on to Act II, Season 2, rather than to an epilogue.
        a.click('#sk-next')
        s = story()
        assert s.get('progress') == 8 and s.get('act') == 2 and s.get('total') == 24, s
        assert title() == 'new season', title()
        a.screenshot(path='ActTwo.png')
        # A replay pays nothing more, and the progress survives a reload.
        a.reload()
        a.click('#story')
        assert story().get('act') == 2 and story().get('progress') == 8, story()
        a.click('[data-act="1"]')
        a.click('[data-stage="2"]')
        assert 'collected' in a.inner_text('.sk-goal').lower()
        drive('rank-run', 0)
        assert cash(a) == total + 250
        a.context.close()

    if 'peer' in flows:
        a = player(seed=rich())
        b = player(os.environ['KASSIE_GUEST'], seed=rich())
        snap = lambda name: a.screenshot(path=name+'.png')
        a.click('#course')
        a.click('#track1')
        b.click('#car2')
        b.click('[aria-label="paint Orchid"]')
        # A respray is a paid part (upgrades.js): Start asks first, nothing is charged silently.
        assert 'buy parts' in b.inner_text('#race').lower()
        before = cash(b)
        b.click('#race')
        b.wait_for_selector('#buyparts')
        assert 'Orchid' in b.inner_text('#dialogContent') and cash(b) == before
        b.click('#buyparts')
        b.wait_for_selector('#garage', state='visible')
        guest = cash(b)
        assert guest < before and 'buy parts' not in b.inner_text('#race').lower()
        for p in [a,b]:
            p.click('#multi')
            p.click('#race')
        a.select_option('#ip','127.0.0.1')
        a.click('#host')
        invite=a.input_value('#invite')
        b.click('#join')
        b.fill('#code',invite)
        b.click('#connect')
        for p in [a,b]:
            p.wait_for_selector('#drive:visible')
            p.keyboard.down('w')
        a.wait_for_timeout(4400)
        snap('Peers')
        b.screenshot(path='Guest.png')
        if 'pairshot' in args: sys.exit()
        b.wait_for_timeout(1250)
        b.keyboard.down('Shift')
        b.wait_for_timeout(2800)
        b.keyboard.up('Shift')
        host_times=finish(a)
        peer_times=finish(b)
        assert host_times==peer_times[::-1]
        assert cash(a) == 5000000 and cash(b) == guest # a peer race pays nothing
        snap('Finish')
    browser.close()
