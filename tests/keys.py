"""Presses every key and opens every panel of the open world in the real game, and fails on any page error.

No Node test can run world.js, so this is what reaches it. Needs Playwright and /usr/bin/chromium, like
world.py. It uses a throwaway profile. Every step is named in the output, so an error says what caused it.
    python3 tests/keys.py
"""
from pathlib import Path
import subprocess
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
launcher = subprocess.Popen(['sh', 'Play.sh', '--no-open'], cwd=root, stdout=subprocess.PIPE, text=True)
faults, step = [], ['start']
# Buttons that end the drive, leave the page, open a file box or start something that takes the player away.
LEAVE = ('leave', 'garage', 'exit', 'quit', 'delete', 'reset', 'export', 'import', 'share', 'online', 'record', 'travel', 'full screen', 'fullscreen')
PANELS = ['Escape', 'j', 'Tab', 'F4', 'F6', 'F7', 'F8']
KEYS = list('cnbzxgqekrvypolt') + ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'i', 'm', '.', 'Enter', ' ', 'Shift', 'F2', 'ArrowUp', 'ArrowLeft']

try:
    launcher.stdout.readline()
    url = launcher.stdout.readline().strip()
    assert url.startswith('http://127.0.0.1:'), url
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path='/usr/bin/chromium', args=['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=gl-egl'])
        context = browser.new_context(viewport={'width': 1280, 'height': 720})
        context.add_init_script("localStorage.setItem('kassie-age','18')")
        page = context.new_page()
        page.set_default_timeout(120000)
        page.on('pageerror', lambda e: faults.append((step[0], str(e)[:300])))
        page.on('console', lambda m: faults.append((step[0], m.text[:300])) if m.type == 'error' and 'Failed to load resource' not in m.text else None)

        def frames():
            return page.evaluate('() => window.__roam?.info().frame ?? -1')

        def settle(ms=250):
            page.wait_for_timeout(ms)

        def shut():
            """Back to the street, whatever is open."""
            for _ in range(6):
                if page.evaluate("""() => {
                    const r = window.__roam
                    document.querySelector('.gogga-close')?.click()
                    return !r.paused && document.querySelector('#rw-panel').hidden && document.querySelector('#rw-customizer').hidden
                }"""): return
                page.keyboard.press('Escape')
                settle(300)
            faults.append((step[0], 'nothing closes this'))
            page.evaluate("() => document.querySelectorAll('#rw-panel button').forEach((b) => /back|close|resume/i.test(b.textContent) && b.click())")

        page.goto(url)
        page.wait_for_selector('#boot', state='detached')
        page.click('#roam')
        page.click('#race')
        page.wait_for_function("() => window.__roam && document.querySelector('#rw-loading')?.hidden && !document.querySelector('#loader')", timeout=300000)
        settle(3000)

        for key in KEYS:
            step[0] = 'key ' + repr(key)
            page.keyboard.press(key)
            settle()
            if key in 'yi': page.keyboard.press('Escape')  # the phone and the pockets: each takes one Escape for itself
            shut()
        page.keyboard.down('w'); settle(1500); page.keyboard.up('w')

        pressed = 0
        for key in PANELS:
            step[0] = 'panel ' + key
            page.keyboard.press(key)
            settle(500)
            labels = page.evaluate("() => [...document.querySelectorAll('#rw-panel button')].filter((b) => !b.disabled && b.offsetParent).map((b) => b.textContent.trim())")
            if not labels:
                state = page.evaluate("() => { const r = window.__roam; return JSON.stringify({ paused: r.paused, cutting: !!r.cutting, bust: !!r.bust, panel: document.querySelector('#rw-panel').hidden, shown: [...document.querySelector('#roam-world').children].filter((e) => !e.hidden && e.offsetParent).map((e) => e.id || e.className).join(' '), focus: document.activeElement?.tagName }) }")
                page.screenshot(path='/tmp/keys-fault.png')
                faults.append((step[0], 'opens nothing (/tmp/keys-fault.png): ' + state))
            shut()
            # Tabs, sorts and switches: each pressed on a freshly opened panel.
            tabs = page.evaluate("() => [...new Set([...document.querySelectorAll('#rw-panel :is(.rw-tab,.rw-sort,.rw-set)')].map((b) => b.textContent.trim()))]")
            for label in dict.fromkeys(tabs):
                if any(w in label.lower() for w in LEAVE): continue
                step[0] = 'panel ' + key + ' > ' + label[:50]
                page.keyboard.press(key)
                settle(200)
                page.evaluate("(t) => [...document.querySelectorAll('#rw-panel button')].find((b) => b.textContent.trim() === t && !b.disabled)?.click()", label)
                pressed += 1
                settle(200)
                shut()

        step[0] = 'customizer'
        page.keyboard.press('F3'); settle(500)
        assert not page.evaluate("() => document.querySelector('#rw-customizer').hidden")
        shut()

        step[0] = 'free will'
        page.evaluate("() => { const r = window.__roam; r.car.vx = r.car.vz = r.car.speed = 0; r.startFree('statue') }")
        settle(800)
        started = page.evaluate("() => !!window.__roam.free.active")
        page.keyboard.down('w'); settle(2500); page.keyboard.up('w')

        step[0] = 'still running'
        before = frames()
        settle(1500)
        assert frames() > before, 'the world has stopped drawing'
        print(len(KEYS), 'keys,', len(PANELS), 'panels,', pressed, 'tabs and switches; free will', 'started' if started else 'found no pavement', flush=True)
        browser.close()
finally:
    launcher.terminate()
    launcher.wait()
for where, what in faults: print('FAULT', where, '|', what)
assert not faults, str(len(faults)) + ' faults'
