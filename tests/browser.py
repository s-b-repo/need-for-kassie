"""Launch two independent game processes and exercise their browser clients."""
from pathlib import Path
import os
import subprocess
import sys
from tempfile import mkdtemp

root = Path(__file__).resolve().parents[1]
launchers = []
try:
    env = os.environ.copy()
    for side in ('HOST', 'GUEST'):
        launcher = subprocess.Popen(['sh', 'Play.sh', '--no-open'], cwd=root,
                                    stdout=subprocess.PIPE, text=True)
        launchers.append(launcher)
        launcher.stdout.readline()
        url = launcher.stdout.readline().strip()
        assert url.startswith('http://127.0.0.1:')
        env['KASSIE_' + side] = url
    captures = mkdtemp(prefix='nfk-browser-')
    print('Test screenshots in', captures, flush=True)
    subprocess.run([sys.executable, '-u', str(root / 'tests/play.py'), *sys.argv[1:]],
                   cwd=captures, env=env, check=True)
finally:
    for launcher in launchers:
        launcher.terminate()
        launcher.wait()
