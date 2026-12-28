"""Headless integration checks using the real WebGL scene and local Gauteng data.

Run python3 tests/world.py [output-dir]. No saves or screenshots in the game
folder are touched. Signal transitions use the in-game test handle to reach stops.
"""
from pathlib import Path
from tempfile import mkdtemp
from time import monotonic
from playwright.sync_api import sync_playwright
import subprocess
import sys

root = Path(__file__).resolve().parents[1]
out = Path(sys.argv[1] if len(sys.argv) > 1 else mkdtemp(prefix="nfk-scenes-"))
out.mkdir(exist_ok=True, parents=True)
service = subprocess.Popen(["sh", "Play.sh", "--no-open"], cwd=root,
                           stdout=subprocess.PIPE, text=True)
try:
    service.stdout.readline()
    url = service.stdout.readline().strip()
    assert url.startswith("http://127.0.0.1:")
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path="/usr/bin/chromium",
                                     args=["--enable-unsafe-swiftshader"])
        page = browser.new_page(viewport={"width": 1440, "height": 810})
        # The game is rated 18+ (public/rating.js): answer its age question before the page loads.
        page.add_init_script("localStorage.setItem('kassie-age', '18')")
        errors = []
        page.on("pageerror", lambda e: errors.append(e.stack))
        page.on("console", lambda msg: errors.append(msg.text[:900]) if msg.type == "error" else None)
        js = page.evaluate
        key = page.keyboard.press

        def until(expr, seconds=35):
            deadline = monotonic() + seconds
            while monotonic() < deadline:
                assert not errors, errors[:3]
                if js(expr):
                    return
                page.wait_for_timeout(100)
            raise AssertionError((expr, page.locator("main").inner_text()[:800]))

        def capture(name):
            page.screenshot(path=out / (name + ".png"), timeout=45000)
            print(name, js("window.__roam?.info().frame"), flush=True)

        def scenes():
            # The saga (saga.js) opens a chapter with a scene and closes a won one with another, then
            # sometimes a choice: Esc skips a scene and Digit1 takes the first answer.
            for _ in range(40):
                screen = js("window.kassieStory?.().screen")
                if screen == "scene": key("Escape")
                elif screen == "choice": key("Digit1")
                else: return
                page.wait_for_timeout(150)

        def dismissPaper():
            # The Daily Gogga (frontpage.js) holds the world still while it is read, after a bust
            # and on leaving free roam. It is drawn in a shadow root, so only a real locator (which
            # pierces it) can find its close button. Then the world runs again.
            try:
                page.wait_for_selector(".gogga-close", timeout=20000)
            except Exception:
                return False
            page.click(".gogga-close")
            until("!window.__roam?.paused", 60)
            return True

        def world():
            scenes()
            until("window.__roam?.info().frame >= 3 && document.querySelector('#rw-loading').hidden")
            assert js("__roam.views >= 5 && __roam.city.edges.size > 30 && __roam.traffic.n > 0")
            assert page.is_visible("#rw-map") and page.is_visible("#rw-credit")
            assert page.inner_text("#rw-name")

        page.goto(url)
        page.click("#roam")
        page.click("#race")
        page.wait_for_selector("#loader [role=progressbar]")
        world()
        page.wait_for_selector("#loader", state="detached")
        capture("Streets")
        page.keyboard.press("j")
        capture("Jobs")
        key("5")
        until("__roam.job?.kind === 'dash'")
        page.keyboard.down("w")
        page.keyboard.down("Shift")
        until("__roam.job?.time < -1 && __roam.car.speed === 0")
        until("__roam.job?.time > 1.25")
        capture("Dash")
        until("!__roam.job && !document.querySelector('#rw-panel').hidden", 400)
        page.keyboard.up("w")
        page.keyboard.up("Shift")
        assert "victory" in page.inner_text("#rw-panel").lower()
        assert js("__roam.earned === 900")
        print(page.inner_text("#rw-panel"), flush=True)
        capture("DashFinish")
        page.get_by_text("Back to the streets").click()
        # A bust costs money, taken from the wallet the dash prize just went into.
        js("__roam.chase.busted = true")
        # Pulled over: the officer may leave room for a cooldrink (corruption.js). Z pays the fine.
        until("__roam.bust || __roam.fined > 0")
        if js("!!__roam.bust"):
            assert "[Z] Fine R400" in page.inner_text("#rw-offer")
            key("z")
        until("__roam.fined > 0")
        assert js("__roam.fined") == 400 and "Fined R400" in page.inner_text("#rw-toast")
        assert js("__roam.chase.heat === 0")
        dismissPaper()
        # A building brought down stops blocking and stays down as rubble.
        fell = js("""(() => {
            const w = __roam; let best = null, bd = 1e9
            for (const t of w.city.tiles.values()) for (const b of t.buildings) {
                if (!b.view || b.made || b.base > 0 || w.solid(b)) continue
                const d = Math.hypot(b.view.cx - w.car.x, b.view.cz - w.car.z)
                if (d < bd) { bd = d; best = b }
            }
            window.__fell = best
            const inside = w.city.inBuilding(best.view.cx, best.view.cz) === best
            w.strike(best, 6, true)
            const standing = !best.down
            w.strike(best, 400, true)
            return [inside, standing, best.down, w.falling]
        })()""")
        print("Collapse", fell, flush=True)
        # A tower only loses masonry, however hard it is hit.
        assert js("""(() => {
            const w = __roam
            for (const t of w.city.tiles.values()) for (const b of t.buildings)
                if (b.view && !b.made && b.base === 0 && w.solid(b)) { w.strike(b, 400, true); w.strike(b, 400, true); return b.down === false && b.h > 0 }
            return true
        })()""")
        assert fell[1] and fell[2] and fell[3] == 1
        until("__roam.falling === 0", 60)
        assert js("__fell.view.done && __roam.city.inBuilding(__fell.view.cx, __fell.view.cz) === null")
        capture("Collapse")
        # The ground under the car is the elevation model's, or zero for a pack without one.
        print("Ground", js("[__roam.terrain.flat, Math.round(__roam.terrain.sea(__roam.car.y)), __roam.car.y - __roam.terrain.height(__roam.car.x, __roam.car.z)]"), flush=True)
        assert js("Math.abs(__roam.car.y - __roam.city.surface(__roam.car.x, __roam.car.z, __roam.car.y + 1).y) < 0.3")
        # Generated scenery around the player: garden walls, trees and people on the pavements.
        scenery = js("""(() => {
            const w = __roam; let walls = 0, trees = 0
            for (const t of w.city.tiles.values()) {
                for (const b of t.buildings) if (b.made === 'wall') walls++
                for (const p of t.props ?? []) if (p.type >= 3 && p.type < 8) trees++
            }
            // Nobody on their feet is left standing inside the car.
            const clear = w.walkers.people.every((p) => p.state !== 'up' || Math.hypot(p.x - w.car.x, p.z - w.car.z) > 0.9)
            return [walls, trees, w.walkers.count, clear, w.imagery.on]
        })()""")
        print("Scenery", scenery, flush=True)
        assert scenery[0] > 0 and scenery[2] > 0 and scenery[3]
        assert scenery[1] > 0 or not scenery[4]
        js("__roam.chase.clear()")
        key("r")
        page.keyboard.down("w")
        until("__roam.car.speed > 5")
        page.keyboard.down("Shift")
        until("__roam.car.tank < 1")
        page.keyboard.up("Shift")
        page.keyboard.up("w")
        key("r")
        until("__roam.car.speed < 1")
        key("c")
        until("!document.querySelector('#rw-cam').hidden")
        # The day has a weather of its own (climate.js): K goes on from whatever it is.
        before = js("__roam.weather.kind")
        key("k")
        until("__roam.weather.kind !== '" + before + "'")
        key("c")
        key("c")
        key("c")
        key("j")
        key("1")
        until("window.__roam.job?.route && !document.querySelector('#rw-route').hidden")
        print("Taximeter", js("[__roam.job.route.stop,__roam.job.route.metres]"))
        assert js("__roam.job.route.metres > 300")
        capture("Route")
        # Position at the actual end node to isolate reward, streaming and stop logic.
        js("async () => {const [,x,z]=__roam.job.route.stop; await __roam.arrive(x,z)}")
        until("!__roam.job && __roam.earned > 900")
        earned = js("__roam.earned - __roam.fined")
        assert js("__roam.fined") == 400
        assert js("kassieProbe().cash") == 40 + earned
        key("Escape")
        capture("Pause")
        key("Escape")
        key("Tab")
        page.locator(".rw-places button").get_by_text("Pretoria", exact=True).hover()
        box = page.locator(".rw-overview").bounding_box()
        assert 0 < box["y"] < box["y"]+box["height"] < 810
        capture("Gauteng")
        for city in ("Pretoria", "Soweto"):
            page.fill(".rw-sidebar input", city)
            page.get_by_role("button", name=city, exact=True).click()
            until("document.querySelector('#rw-panel').hidden && __roam.views > 3")
            assert js("""city => {
              const p=__roam.manifest.places.find(q=>q[0]===city), c=__roam.car
              return Math.hypot(c.x-p[2], c.z+p[3])<401 && __roam.city.offRoad(c.x,c.z)===0
            }""", city)
            print(city, js("[__roam.views, __roam.city.edges.size, __roam.city.tiles.size]"), flush=True)
            if city == "Pretoria":
                key("Tab")
        key("Escape")
        page.get_by_text("Leave free roam").click()
        dismissPaper()
        until("!window.__roam && kassieProbe().mode==='garage'")
        page.reload()
        assert js("kassieProbe().cash") == 40 + earned
        # Unlock just these chapters in this disposable profile.
        js("localStorage.setItem('need-for-kassie:p1:career:2', '4')")
        page.reload()
        page.click("#story")
        page.click('[data-stage="2"]')
        page.click("#sk-play")
        world()
        until("__roam.job?.route && __roam.weather.night > .6")
        capture("NightShift")
        for step in range(5):
            until(f"__roam.job?.step === {step} && __roam.job?.route")
            print(js("__roam.job.route.stop"), flush=True)
            js("async () => {const [,x,z]=__roam.job.route.stop; await __roam.arrive(x,z)}")
        until("['scene', 'choice', 'result'].includes(window.kassieStory?.().screen)")
        scenes()
        page.wait_for_selector("#sk-next")
        assert js("kassieProbe().cash") == 40 + earned + 9500 + 1500  # the prize and the undamaged car's side goal
        page.click("#sk-back")
        page.click("#story")
        page.click('[data-stage="4"]')
        page.click("#sk-play")
        world()
        until("__roam.chase.units.some(u=>u.vehicle===7) && __roam.weather.kind==='rain'")
        capture("TailLights")
        key("Escape")
        page.get_by_text("Back to story").click()
        page.wait_for_selector("#sk-next, #sk-play")
        assert js("kassieProbe().cash") == 40 + earned + 9500 + 1500  # the prize and the undamaged car's side goal
        assert not errors, errors
        browser.close()
        print("PASS", out, flush=True)
finally:
    service.terminate()
    service.wait()
