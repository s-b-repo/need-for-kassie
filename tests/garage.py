"""Goes through the garage and the main menu in the real game: the age question, every car, part, dialog and
profile button, buying, and what is still there after a reload. Fails on any page error.

Needs Playwright and /usr/bin/chromium, like world.py. It uses throwaway profiles. It never agrees to go
online: that would publish this computer's address.
    python3 tests/garage.py
"""
from pathlib import Path
import json, subprocess
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
launcher = subprocess.Popen(['sh', 'Play.sh', '--no-open'], cwd=root, stdout=subprocess.PIPE, text=True)
faults, step = [], ['start']

def wallet(cash, owned=(0,)):
    save = json.dumps({'cash': cash, 'earned': 0, 'spent': 0, 'owned': list(owned), 'paid': [], 'log': []})
    return "localStorage['need-for-kassie:wallet:1'] ??= " + json.dumps(save) + ";localStorage['kassie-age'] = '18'"

try:
    launcher.stdout.readline()
    url = launcher.stdout.readline().strip()
    assert url.startswith('http://127.0.0.1:'), url
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path='/usr/bin/chromium', args=['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=gl-egl'])

        def visit(seed=''):
            context = browser.new_context(viewport={'width': 1440, 'height': 810})
            if seed: context.add_init_script(seed)
            page = context.new_page()
            page.set_default_timeout(30000)
            page.on('pageerror', lambda e: faults.append((step[0], str(e)[:300])))
            page.on('console', lambda m: faults.append((step[0], m.text[:300])) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
            page.goto(url)
            ready(page)
            return page

        def ready(page):
            page.wait_for_function('() => window.kassieProbe')
            page.wait_for_selector('#boot', state='detached')

        def again(page):
            page.reload()
            ready(page)

        def probe(page): return page.evaluate('() => kassieProbe()')
        def at(name): step[0] = name; print(name, flush=True)
        def shut(page): return page.is_hidden('#overlay')
        def tidy(page, where):
            """No two buttons or boxes of a dialog on top of each other, and none outside it."""
            clash = page.evaluate("""() => {
              const box = document.querySelector('#overlay article').getBoundingClientRect(), out = []
              const all = [...document.querySelectorAll('#dialogContent :is(button, input, select, textarea)')].filter((e) => e.offsetParent).map((e) => [e.id || e.textContent.trim().slice(0, 20), e.getBoundingClientRect()])
              all.forEach(([a, r], i) => {
                if (r.left < box.left || r.right > box.right + 1) out.push(a + ' sticks out')
                for (const [b, q] of all.slice(i + 1)) if (Math.min(r.right, q.right) - Math.max(r.left, q.left) > 1 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 1) out.push(a + ' is over ' + b)
              })
              return out
            }""")
            assert not clash, where + ': ' + ', '.join(clash)

        at('age question')
        p = visit()
        p.wait_for_selector('#age-adult')
        before = p.inner_text('#name')
        for key in ['Escape', '2', 'ArrowRight', 'm']: p.keyboard.press(key)
        assert p.is_visible('#age-adult') and p.evaluate("() => document.querySelector('#garage').inert"), 'a key gets past the age question'
        p.click('#age-minor')
        p.keyboard.press('Escape')
        assert 'adults only' in p.inner_text('#dialogContent') and not shut(p)
        again(p)
        p.click('#age-adult')
        assert shut(p) and not p.evaluate("() => document.querySelector('#garage').inert")
        again(p)
        assert p.query_selector('#age-adult') is None, 'asked twice'
        assert p.inner_text('#name') == before, 'a key behind the age question changed the car'
        p.context.close()

        at('every car, in 3D and as a drawing')
        for look in ['on', 'off']:
            p = visit(wallet(40) + ";localStorage['kassie-garage-3d'] = '" + look + "'")
            if look == 'on': p.wait_for_selector('#coupe canvas.turntable')
            names = set()
            cars = p.evaluate("() => [...document.querySelectorAll('.fleet-rail button')].map((b) => b.id)")
            assert len(cars) > 15
            for car in cars:
                step[0] = look + ' ' + car
                p.click('#' + car)
                names.add(p.inner_text('#name'))
                assert p.get_attribute('#' + car, 'aria-pressed') == 'true'
                shown = p.inner_text('#garage') + p.inner_html('#coupe')
                for bad in ('undefined', 'NaN', '[object'): assert bad not in shown, car + ' shows ' + bad
                for tab in ['lights', 'tune', 'looks']:
                    p.click('#' + tab)
                    text = p.inner_text('#parts')
                    assert text and 'undefined' not in text and 'NaN' not in text, car + ' ' + tab
                if look == 'on': p.wait_for_selector('#coupe canvas.turntable')
                else: assert p.query_selector('#coupe svg'), car + ' has no drawing'
            assert len(names) == len(cars), 'two cars share a name'
            for cat in ['street', 'perf', 'heavy', 'prizes', 'all']:
                p.click('[data-cat=' + cat + ']')
                assert p.locator('.fleet-rail button').count() > 0, cat
            assert p.locator('.fleet-rail button').count() == len(cars)
            for service in p.evaluate("() => [...document.querySelectorAll('#fleet .service')].map((b) => b.id)"):
                p.click('#' + service)
                for unit in p.evaluate("() => [...document.querySelectorAll('.fleet-rail button')].map((b) => b.id)"):
                    step[0] = look + ' ' + unit
                    p.click('#' + unit)
                    p.wait_for_timeout(150)
                    assert 'view only' in p.inner_text('#race').lower() and 'undefined' not in p.inner_text('#garage')
                p.click('#race')
                assert shut(p), 'a car on show can be started'
            p.click('[data-service=""]')
            p.context.close()

        at('every part')
        p = visit(wallet(5000000))
        report = p.evaluate("""() => {
          const wrong = [], $ = (s) => document.querySelector(s)
          let seen = 0
          for (const tab of ['looks', 'lights', 'tune']) {
            $('#' + tab).click()
            for (const { k, i } of [...document.querySelectorAll('.swatch button')].map((b) => b.dataset).map(({ part, i }) => ({ k: part, i }))) {
              const one = () => $('.swatch button[data-part="' + k + '"][data-i="' + i + '"]')
              one().click(); seen++
              if (!one().classList.contains('chosen')) wrong.push(k + ' ' + i + ' was not chosen')
            }
            const rows = [...document.querySelectorAll('#parts .row button')].map((b) => b.getAttribute('aria-label')).filter(Boolean)
            for (const label of rows) {
              const row = () => $('#parts .row button[aria-label="' + label + '"]')
              const text = () => row().textContent, end = (n) => row().querySelectorAll('b')[n].click()
              const first = text(), all = [first]
              for (let n = 0; n < 40; n++) { end(1); seen++; if (text() === first) break; all.push(text()) }
              if (text() !== first) wrong.push(label + ' never comes round')
              if (new Set(all).size !== all.length) wrong.push(label + ' has the same choice twice')
              end(0)
              if (text() !== all.at(-1)) wrong.push(label + ' does not go back')
              end(1)
              if (/undefined|NaN/.test(all.join())) wrong.push(label + ' ' + all.join())
            }
          }
          return { wrong, seen }
        }""")
        assert not report['wrong'], report['wrong']
        assert report['seen'] > 80, report['seen']
        assert probe(p)['cash'] == 5000000, 'trying parts on costs money'

        at('buying parts')
        p.click('#reset')
        p.click('#tune')
        p.click('[data-part=engine]')
        assert 'buy parts' in p.inner_text('#race').lower()
        p.click('#race')
        p.click('#exit')
        assert probe(p)['cash'] == 5000000
        p.click('#race')
        p.click('#unfit')
        assert 'buy' not in p.inner_text('#race').lower() and probe(p)['cash'] == 5000000
        p.click('[data-part=engine]')
        p.click('#race')
        tidy(p, 'parts')
        price = int(''.join(c for c in p.inner_text('#buyparts') if c.isdigit()))
        p.click('#buyparts')
        assert price > 0 and probe(p)['cash'] == 5000000 - price
        engine = p.inner_text('[data-part=engine]')
        again(p)
        p.click('#tune')
        assert p.inner_text('[data-part=engine]') == engine and probe(p)['cash'] == 5000000 - price, 'the part was not kept'
        assert 'buy' not in p.inner_text('#race').lower(), 'the part has to be paid twice'

        at('buying a car')
        cash = probe(p)['cash']
        p.click('#car2')
        p.click('#looks')
        p.click('[data-part=rims]')
        p.click('#race')
        price = int(''.join(c for c in p.inner_text('#buy') if c.isdigit()))
        p.click('#buy')
        assert price > 0 and probe(p)['cash'] == cash - price
        assert 'buy' not in p.inner_text('#race').lower(), 'the new car still has to be paid for'
        again(p)
        p.click('#car2')
        assert 'locked' not in p.inner_text('#owner').lower() and probe(p)['cash'] == cash - price
        p.click('[data-cat=prizes]')
        p.click('.fleet-rail button')
        p.click('#race')
        assert 'nobody sells' in p.inner_text('#dialogContent').lower() and p.query_selector('#buy') is None
        p.click('#exit')
        p.context.close()

        at('no money')
        p = visit(wallet(40))
        p.click('#car2')
        p.click('#race')
        assert p.is_visible('#short') and p.query_selector('#buy') is None
        p.click('#exit')
        assert probe(p)['cash'] == 40

        at('dialogs')
        for name in ['cash', 'records', 'controls', 'crews', 'player', 'course']:
            step[0] = 'dialog ' + name
            for way in ['key', 'cross', 'beside']:
                p.click('#' + name)
                text = p.inner_text('#overlay')
                tidy(p, name)
                assert len(text) > 40 and 'undefined' not in text and 'NaN' not in text, name
                if way == 'key': p.keyboard.press('Escape')
                elif way == 'cross': p.click('#close')
                elif name != 'player': p.mouse.click(8, 400)  # the profile dialog has a name box, so it stays
                else: p.mouse.click(8, 400); assert not shut(p); p.keyboard.press('Escape')
                assert shut(p), name + ' ' + way
        p.click('#story')
        p.wait_for_function("() => kassieProbe().mode === 'story'")
        p.keyboard.press('Escape')
        p.wait_for_function("() => kassieProbe().mode === 'garage'")

        at('courses and modes')
        p.click('#course')
        for i in range(p.locator('#dialogContent [id^=track]').count()):
            if shut(p): p.click('#course')
            name = p.inner_text('#track%d strong' % i)
            p.click('#track%d' % i)
            assert p.inner_text('#track').lower() == name.lower() and probe(p)['track'] == i
        p.click('#course')
        heat = p.get_attribute('#heat', 'aria-pressed')
        p.click('#heat')
        assert p.get_attribute('#heat', 'aria-pressed') != heat
        p.keyboard.press('Escape')
        again(p)
        p.click('#course')
        assert p.get_attribute('#heat', 'aria-pressed') != heat, 'police heat was not kept'
        p.keyboard.press('Escape')
        labels = set()
        for mode in ['solo', 'multi', 'roam', 'online']:
            p.click('#car0'); p.click('#' + mode)
            labels.add(p.inner_text('#race'))
        assert len(labels) == 4
        p.click('#race')  # online: asks before anything is shared
        p.wait_for_selector('#mesh-agree')
        tidy(p, 'online')
        p.keyboard.press('Escape')
        assert shut(p)
        p.click('#multi'); p.click('#race')
        p.wait_for_selector('#overlay:not([hidden])')
        p.keyboard.press('Escape')

        at('keys')
        p.click('#car0')
        p.evaluate('() => document.activeElement.blur()')
        first = p.inner_text('#name')
        p.keyboard.press('ArrowRight'); second = p.inner_text('#name')
        p.keyboard.press('ArrowLeft')
        assert second != first and p.inner_text('#name') == first
        for n in range(1, 10):
            p.keyboard.press(str(n))
            assert 'undefined' not in p.inner_text('#name')
        p.keyboard.press('1')
        assert p.inner_text('#name') == first
        for key, button in [('p', '#music'), ('m', '#audio')]:
            was = p.get_attribute(button, 'aria-pressed')
            p.keyboard.press(key)
            now = p.get_attribute(button, 'aria-pressed')
            p.keyboard.press(key)
            assert now != was and p.get_attribute(button, 'aria-pressed') == was, button
        heard = set()
        for _ in range(8):
            p.keyboard.press('o'); p.wait_for_timeout(150)
            heard.add(p.inner_text('#now-playing'))
        assert len(heard) >= 5, heard

        at('profiles')
        names = lambda: probe(p)['accounts']
        home = probe(p)['account']
        p.click('#player')
        p.fill('#acct-new-name', '<b>Lindiwe</b> & co')
        with p.expect_navigation(): p.click('#acct-create')
        ready(p)
        made = probe(p)['account']
        assert made != home and set(names()) == {home, made}
        fresh = probe(p)['cash']
        p.click('#player')
        tidy(p, 'two profiles')
        assert p.query_selector('#dialogContent .row b b') is None and made in p.inner_text('#dialogContent'), 'a name is read as HTML'
        p.click('[data-acct-rename] >> nth=1')
        tidy(p, 'renaming')
        p.fill('#acct-rename-name', 'Thandi')
        p.click('#acct-rename-save')
        assert 'Thandi' in names() and 'Thandi' in p.inner_text('#player')
        p.click('[data-acct-delete] >> nth=0')
        tidy(p, 'deleting')
        p.click('#acct-delete-cancel')
        assert len(names()) == 2 and p.is_hidden('#acct-delete-box')
        with p.expect_navigation(): p.click('[data-acct-switch]')
        ready(p)
        assert probe(p)['account'] == home and probe(p)['cash'] == 40, 'the first profile lost its money'
        p.click('#player')
        p.click('[data-acct-delete] >> nth=1')
        assert 'Thandi' in p.inner_text('#acct-delete-text')
        p.click('#acct-delete-confirm')
        assert names() == [home]
        left = p.evaluate("() => Object.keys(localStorage).filter((k) => localStorage[k].includes('Thandi'))")
        assert not left, left
        p.click('[data-acct-delete]')
        with p.expect_navigation(): p.click('#acct-delete-confirm')
        ready(p)
        assert len(names()) == 1 and shut(p)
        p.context.close()
        browser.close()
except AssertionError as e:
    faults.append((step[0], 'check failed: ' + (str(e) or 'line ' + str(e.__traceback__.tb_lineno))))
finally:
    launcher.terminate()
    launcher.wait()
for where, what in faults: print('FAULT', where, '|', what)
assert not faults, str(len(faults)) + ' faults'
print('garage and menus: no faults')
