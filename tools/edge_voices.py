#!/usr/bin/env python3
"""South African voices from Microsoft's online read-aloud service, through edge-tts (github.com/rany2/edge-tts).

Every line is sent to Microsoft to be spoken, so this needs the internet. Used by street_voices.mjs and bar_voices.py.
Lines already fetched are kept in the cache folder and not asked for again.

    python edge_voices.py jobs.json cache/      jobs: [{"voice": "luke", "text": "..."}]  ->  cache/<name>.mp3
"""
import asyncio, hashlib, json, os, sys

VOICES = {'luke': 'en-ZA-LukeNeural', 'leah': 'en-ZA-LeahNeural', 'willem': 'af-ZA-WillemNeural', 'adri': 'af-ZA-AdriNeural', 'themba': 'zu-ZA-ThembaNeural', 'thando': 'zu-ZA-ThandoNeural'}


def name(voice, text):
    return hashlib.sha1((voice + '|' + text).encode()).hexdigest()[:20] + '.mp3'


async def fetch(jobs, cache, at_once=4):
    import edge_tts
    todo = {name(j['voice'], j['text']): j for j in jobs}
    todo = [(n, j) for n, j in todo.items() if not os.path.exists(os.path.join(cache, n))]
    failed, done = [], 0

    async def worker():
        nonlocal done
        while todo:
            n, j = todo.pop()
            path = os.path.join(cache, n)
            for wait in (1, 3, 8, 20, 40, None):
                try:
                    await asyncio.wait_for(edge_tts.Communicate(j['text'], VOICES[j['voice']]).save(path + '.part'), 60)
                    os.rename(path + '.part', path)
                    done += 1
                    if done % 100 == 0:
                        print(done, 'spoken,', len(todo), 'to go', flush=True)
                    break
                except Exception as e:
                    if wait is None:
                        failed.append((j, repr(e)))
                    else:
                        await asyncio.sleep(wait)
    await asyncio.gather(*(worker() for _ in range(at_once)))
    return done, failed


if __name__ == '__main__':
    os.makedirs(sys.argv[2], exist_ok=True)
    done, failed = asyncio.run(fetch(json.load(open(sys.argv[1])), sys.argv[2]))
    print(done, 'spoken,', len(failed), 'failed')
    for j, e in failed[:10]:
        print(' ', j, e)
    sys.exit(1 if failed else 0)
