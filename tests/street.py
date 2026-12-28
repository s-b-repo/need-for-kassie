"""Play the local game in a disposable profile. Exercise audio, AI and player signals."""
from pathlib import Path
from tempfile import mkdtemp
import subprocess
import sys
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]
out=Path(sys.argv[1]) if len(sys.argv)>1 else Path(mkdtemp(prefix="nfk-road-"))
out.mkdir(exist_ok=True,parents=True)
service=subprocess.Popen(["sh","Play.sh","--no-open"],cwd=root,stdout=subprocess.PIPE,text=True)
try:
    service.stdout.readline()
    url=service.stdout.readline().strip()
    assert url.startswith("http://127.0.0.1:")
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path="/usr/bin/chromium",args=["--enable-unsafe-swiftshader"])
        page=browser.new_page(viewport={"width":1440,"height":810})
        # The game is rated 18+ (public/rating.js): answer its age question before the page loads.
        page.add_init_script("localStorage.setItem('kassie-age','18')")
        errors=[]
        page.on("pageerror",lambda e:errors.append(e.stack))
        page.on("console",lambda m:errors.append(m.text[:450]) if m.type=="error" else None)
        # Observe the real local media element without replacing its playback.
        page.add_init_script("""HTMLMediaElement.prototype.play=new Proxy(HTMLMediaElement.prototype.play,{
            apply(fn,obj,args){window.fmTrack=obj;return Reflect.apply(fn,obj,args)}
        })""")
        js=page.evaluate
        key=page.keyboard.press
        def until(expr,timeout=65000):
            assert not errors,errors
            page.wait_for_function('() => '+expr,timeout=timeout)
        def shot(name):
            page.screenshot(path=out/(name+'.png'),timeout=45000)
            print(name, js("window.__roam?.signalText"),flush=True)
        page.goto(url)
        page.click("#next-track")
        for i in range(1,7):
            if i>1:key("o")
            until(f"window.fmTrack?.src.includes('/0{i}-') && !fmTrack.paused && fmTrack.currentTime>.08")
            print(js("document.querySelector('#now-playing').textContent"),flush=True)
        key("m")
        assert js("fmTrack.paused")
        key("m")
        until("!fmTrack.paused")
        page.reload()
        page.click("#roam")
        page.click("#race")
        until("window.__roam?.junctionArt.lamp.count>0 && __roam.signalText.includes('Metro')")
        until("window.fmTrack?.src.includes('/06-') && !fmTrack.paused")
        key("p")
        assert js("fmTrack.paused")
        assert js("__roam.marshals.some(m=>m.node && m.unit?.visible) && __roam.junctionArt.lines.geometry.drawRange.count>0")
        assert js("__roam.junctionArt.boards.some(b=>b.mesh.visible && b.mesh.name==='Pritchard Street')")
        assert js("__roam.car.speed===0")
        shot('MetroPoint')
        key("b")
        until("__roam.traffic.signalMode===1 && __roam.marshals.every(m=>!m.node)")
        assert js("__roam.junctionArt.lamp.count>0")
        shot('Working')
        key("b")
        until("__roam.traffic.signalMode===2 && __roam.junctionArt.lamp.count===0")
        assert js("__roam.signalText.includes('4-way stop')")
        shot('RobotsOut')
        # Advance to just before the stop bar. Let the normal clock grant the turn.
        js("""() => {const c=__roam.car,d=parseFloat(__roam.signalText.split('/').pop())-1.5;
            c.x+=Math.sin(c.h)*d;c.z-=Math.cos(c.h)*d}""")
        until("__roam.signalText.includes('Wait')")
        until("__roam.signalText.includes('Your turn')")
        key("b")
        until("__roam.traffic.signalMode===3 && __roam.signalText.includes('Metro')")
        js("__roam.traffic.time=0")
        until("__roam.signalText.includes('Hold')")
        page.keyboard.down("w")
        until("__roam.chase.heat>0")
        page.keyboard.up("w")
        assert js("__roam.chase.units.length>0 || __roam.chase.heat>=1")
        print("Metro response", js("[__roam.car.speed,__roam.chase.heat,__roam.chase.units.length]"),flush=True)
        key("Escape")
        page.get_by_text("Leave free roam").click()
        # With a star on him the police remember it: he is told so first, and may go all the same.
        page.get_by_text("KSS is still behind you").wait_for(timeout=20000)
        page.get_by_role("button",name="Go to the garage").click()
        # The Daily Gogga (frontpage.js) stays up until it is read, if the drive was long enough for one.
        try:
            page.wait_for_selector(".gogga-close",timeout=20000)
            page.click(".gogga-close")
        except Exception: pass
        until("!window.__roam")
        assert not errors,errors
        browser.close()
        print("PASS",out)
finally:
    service.terminate()
    service.wait()
