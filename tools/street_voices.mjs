#!/usr/bin/env node
// Voices for the people on the pavement (public/reactions.js, public/crimes.js): every line spoken by a man and
// by a woman, three of each, in the voice of the temper it belongs to. The game adds a pitch of each person's own on top
// (reactions.js voiceOf), so two people of one temper do not sound alike either.
//
// Spoken by two South African voices, a man's and a woman's, from Microsoft's online read-aloud service through
// edge-tts (tools/edge_voices.py): every line that is made is sent there. Without edge-tts, or with --flite, by flite,
// the speech engine inside ffmpeg, on this machine and a good deal more like a robot. Better still: record a line
// elsewhere and save it over the same file; the name is worked out from the words (reactions.js voiceId).
//
//   node tools/street_voices.mjs [--all] [--flite]   makes what is missing (--all: everything), removes what is no longer said
//   EDGE_PYTHON=…/bin/python    a Python that has edge-tts; else ~/voice-tools/edge/bin/python, else python3
import { createHash } from 'node:crypto'
import { execFile, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BYSTANDER, HOOT, LAST, MOMENT, PEOPLE, TEMPERS, VOICES, WHISTLE, voiceId } from '../public/reactions.js'
import { SPOKEN } from '../public/crimes.js'
import { SPOKEN as MIC, REMARKS } from '../public/openmic.js'

const OUT = fileURLToPath(new URL('../public/assets/talk/', import.meta.url))
// [flite voice, pitch, tempo, more filters]: [a man's, a woman's]
const STYLE = {
  chill: [['awb', 0.84, 0.86], ['slt', 0.9, 0.86]],
  proud: [['rms', 0.86, 0.9, 'bass=g=5'], ['slt', 0.84, 0.9, 'bass=g=3']],
  hothead: [['kal16', 1.12, 1.12, 'volume=3,alimiter=limit=0.7,treble=g=4'], ['slt', 1.16, 1.14, 'volume=3,alimiter=limit=0.7,treble=g=3']],
  shy: [['rms', 1.2, 0.96, 'lowpass=f=3400,vibrato=f=6.5:d=0.18'], ['slt', 1.24, 0.98, 'lowpass=f=3600,vibrato=f=6.5:d=0.18']],
  joker: [['awb', 1.16, 1.04, 'vibrato=f=3.1:d=0.4'], ['slt', 1.1, 1.06, 'vibrato=f=3.1:d=0.4']],
  busy: [['kal16', 0.98, 1.28], ['slt', 1.0, 1.28]],
  hustler: [['rms', 1.02, 1.14, 'equalizer=f=1500:t=q:w=1:g=6'], ['slt', 0.94, 1.14, 'equalizer=f=1500:t=q:w=1:g=6']],
  dreamer: [['awb', 1.0, 0.76, 'aecho=0.8:0.6:60|110:0.3|0.18,vibrato=f=0.8:d=0.4'], ['slt', 1.06, 0.76, 'aecho=0.8:0.6:60|110:0.3|0.18,vibrato=f=0.8:d=0.4']],
  old: [['awb', 0.78, 0.8, 'vibrato=f=5:d=0.3'], ['slt', 0.8, 0.8, 'vibrato=f=5:d=0.3']],
  puffed: [['kal16', 1.04, 1.1, 'tremolo=f=3:d=0.5'], ['slt', 1.08, 1.1, 'tremolo=f=3:d=0.5']],
  gruff: [['rms', 0.76, 0.98, 'bass=g=7,volume=2,alimiter=limit=0.7'], ['slt', 0.8, 1, 'bass=g=5']],
  small: [['slt', 1.42, 1.02], ['slt', 1.52, 1.04]],
}
// The open mic (public/openmic.js): one voice each, made to be heard over a police radio.
const RADIO = {
  mok: ['rms', 1.06, 1.02], con: ['slt', 0.9, 1.02], pil: ['slt', 1.02, 1.12, 'treble=g=3'], ven: ['awb', 0.8, 0.94, 'bass=g=6'],
  dub: ['awb', 1.14, 0.96], nom: ['slt', 1.1, 1.12, 'volume=4,alimiter=limit=0.6,treble=g=4'], zan: ['slt', 1.24, 1.04],
}
// Three people for each line and sex, so that one temper is not one voice. The second and third have another
// throat (tract: longer below 1, so larger and darker) as well as another pitch; men another engine voice too.
const TAKES = {
  m: [null, { base: { awb: 'rms', rms: 'awb', kal16: 'rms' }, tract: 0.9, pitch: 1.04, tempo: 0.97 }, { base: { awb: 'kal16', rms: 'kal16', kal16: 'awb' }, tract: 1.1, pitch: 0.95, tempo: 1.03 }],
  f: [null, { tract: 0.87, pitch: 1.02, tempo: 0.95 }, { tract: 1.12, pitch: 0.94, tempo: 1.04 }],
}
// Who says the lines of soundstage.json that nobody has recorded.
const CAST = {
  'Constable Mokoena': RADIO.mok, 'KSS control': RADIO.con, 'Sergeant Pillay': RADIO.pil, 'Captain Venter': RADIO.ven, drunk: ['awb', 0.92, 0.74, 'vibrato=f=1.6:d=0.6'],
  soldier: ['rms', 0.82, 1.06, 'bass=g=5'], army: ['rms', 0.78, 1, 'bass=g=6'], security: ['kal16', 0.9, 1.02], mechanic: ['rms', 0.76, 0.98, 'bass=g=7'], 'taxi driver': ['awb', 0.96, 1.12],
}
const CROWD = { police: ['proud', 'gruff', 'busy', 'chill'], 'angry driver': ['hothead', 'gruff', 'busy', 'hustler'], protestor: ['hothead', 'proud'] }
// The same people when edge-tts speaks: [voice, pitch, tempo, more filters, throat]. Real voices need far less done
// to them. English goes to the two en-ZA voices only: the Afrikaans and isiZulu ones read it by their own spelling.
const EDGE_WHO = { m: 'luke', f: 'leah' }, EDGE_TAKES = [[1, 1, 1], [0.9, 0.97, 0.97], [1.09, 1.03, 1.03]] // throat, pitch, tempo
const EDGE_CAST = {
  'Constable Mokoena': ['luke', 1.04, 1.12, , 1.05], 'KSS control': ['leah', 0.96, 1.08, , 0.95], 'Sergeant Pillay': ['leah', 1.06, 1.14, , 1.08], 'Captain Venter': ['luke', 0.86, 1.02, 'bass=g=3', 0.86],
  mok: ['luke', 1.04, 1.12, , 1.05], con: ['leah', 0.96, 1.08, , 0.95], pil: ['leah', 1.06, 1.14, , 1.08], ven: ['luke', 0.86, 1.02, 'bass=g=3', 0.86], dub: ['luke', 1.12, 1.02, , 1.12], nom: ['leah', 1.02, 1.16, 'volume=2,alimiter=limit=0.7', 0.9], zan: ['leah', 1.14, 1.08, , 1.15],
  drunk: ['luke', 0.95, 0.84, 'vibrato=f=1.1:d=0.35', 0.95], soldier: ['luke', 0.9, 1.1, 'bass=g=3', 0.9], army: ['luke', 0.86, 1.06, 'bass=g=4', 0.88], security: ['luke', 0.98, 1.06, , 1.07], mechanic: ['luke', 0.88, 1.04, 'bass=g=3', 0.92], 'taxi driver': ['luke', 1.05, 1.18, , 0.96],
}
const OWN = { gogo: 'old', elder: 'old', jogger: 'puffed', worker: 'gruff', guard: 'proud', youth: 'joker', child: 'small' }
// What flite cannot say as it is written.
const SAY = [
  [/\bHA+IBO\b/gi, 'High baw'], [/\bSipho\b/gi, 'See paw'], [/\bNomsa\b/gi, 'Nom sah'], [/\bZandile\b/gi, 'Zun dee leh'], [/\bMokoena\b/gi, 'Mo kwen ah'], [/\bDube\b/gi, 'Doo beh'], [/\bPillay\b/gi, 'Pill eye'], [/\bVenter\b/gi, 'Fenter'], [/\bSisi\b/gi, 'See see'], [/\bGauteng\b/gi, 'How teng'], [/\bmielies\b/gi, 'meelies'], [/\bgogo\b/gi, 'gaw gaw'], [/\bTazz\b/g, 'Taz'],
  [/\bHeita\b/gi, 'Hey ta'], [/\bEish\b/gi, 'Aysh'], [/\bYebo\b/gi, 'Yeh baw'], [/\bVoetsek\b/gi, 'Foot seck'], [/\bHayi\b/gi, 'High ee'], [/\bYoh\b/gi, 'Yaw'],
  [/\bVimbani\b/gi, 'Veem bah nee'], [/\bVimba\b/gi, 'Veem bah'], [/\bNgiyabonga\b/gi, 'Ngee yah bong gah'], [/\bhadedas\b/gi, 'hah dee dahs'], [/\bHaibo\b/gi, 'High baw'],
  [/\bAow\b/gi, 'Ow'], [/\bAAAH\b/g, 'aah'], [/\biiiiit\b/g, 'eet'], [/PA+RP/gi, 'parp'], [/\bskelms\b/gi, 'skellems'], [/\bneh\b/gi, 'nay'], [/\bbra\b/gi, 'brah'], [/toooo/g, 'too'], [/Hoooot/g, 'hoot'],
  [/\bSABS\b/g, 'S A B S'], [/\bTV\b/g, 'T V'], [/\bHR\b/g, 'H R'], [/\bR(\d+)\b/g, '$1 rand'], [/[…—]/g, ', '], [/[“”*]/g, ''], [/’/g, "'"], [/\s+/g, ' '],
]
const { round } = Math
const PY = process.env.EDGE_PYTHON ?? [join(homedir(), 'voice-tools/edge/bin/python')].find(existsSync) ?? 'python3'
const EDGE = !process.argv.includes('--flite') && spawnSync(PY, ['-c', 'import edge_tts']).status === 0
const CACHE = join(homedir(), '.cache/kassie-voices')
// The words as the en-ZA voices want them: no stage signs, nothing drawn out, and a few words by their sound.
const plain = (t) => [[/\bdoos\b/gi, 'doo-us'], [/\bsies\b/gi, 'siss'], [/\bvetkoek\b/gi, 'fet-cook'], [/\beish\b/gi, 'aysh'], [/\bvoetsek\b/gi, 'foot-sek'], [/\bbra\b/g, 'brah'], [/\bVenter\b/g, 'Fenter'], [/\bMokoena\b/g, 'Mokwena'], [/\bhaibo\b/gi, 'high-bo'], [/\bngiyabonga\b/gi, 'ngee-yah-bong-gah'], [/\bvimbani\b/gi, 'veem-bah-nee'], [/\bvimba\b/gi, 'veem-bah'], [/\bheita\b/gi, 'hey-tah'], [/\byebo\b/gi, 'yeh-baw'], [/\bhayi\b/gi, 'high-ee'], [/\bsharp sharp\b/gi, 'sharp, sharp']].reduce((s, [a, b]) => s.replace(a, b), tidy(t))
const tidy = (t) => t.replace(/[“”*]/g, '').replace(/’/g, "'").replace(/\bHA+IBO\b/gi, 'Haibo').replace(/\bAAAH\b/g, 'Aah').replace(/toooo/g, 'too').replace(/Hoooot/g, 'Hoot').replace(/\biiiiit\b/g, 'it').replace(/PA+RP/gi, 'parp').replace(/\bR(\d+)\b/g, '$1 rand')
  .replace(/\b[A-Z]{4,}\b/g, (w) => (w === 'SABS' ? w : w.toLowerCase())).replace(/\s+/g, ' ').trim()
// A temper on a real voice: the same leaning, at under half the strength; echoes and shakes stay with flite.
const soft = ([, pitch, tempo, more], k, [throat, p, t]) => [EDGE_WHO[k], round((1 + (pitch - 1) * 0.42) * p * 1e3) / 1e3, round((1 + (tempo - 1) * 0.6 + 0.05) * t * 1e3) / 1e3, more?.split(',').filter((f) => /^(bass|volume|alimiter)/.test(f)).map((f) => f.replace(/^volume=[34]/, 'volume=2')).join(',') || undefined, throat === 1 ? undefined : throat]
// A style as said by another of its people (TAKES).
const as = (style, t) => (t ? [t.base?.[style[0]] ?? style[0], style[1] * t.pitch, style[2] * t.tempo, style[3], t.tract] : style)
const lines = new Map() // text -> [style, which: 'mf']
const add = (list, style, who = 'mf') => { for (const t of list) if (!lines.has(t)) lines.set(t, [typeof style === 'function' ? style(t) : style, who]) }
const any = (t) => TEMPERS[parseInt(voiceId(t), 36) % TEMPERS.length]
for (const t of TEMPERS) { add(HOOT[t].flat(), t); add(WHISTLE[t].flat(), t); add(LAST[t][1], t) }
for (const [who, list] of Object.entries(PEOPLE)) add(list, OWN[who], who === 'gogo' ? 'f' : who === 'elder' ? 'm' : 'mf')
for (const list of Object.values(MOMENT)) add(list, any)
add(BYSTANDER, any)
add(SPOKEN.crook, (t) => ['gruff', 'hothead', 'hustler', 'busy'][parseInt(voiceId(t), 36) % 4])
add(SPOKEN.victim, (t) => ['hothead', 'shy', 'proud', 'joker'][parseInt(voiceId(t), 36) % 4])

add([...REMARKS.live, ...REMARKS.after], any)

mkdirSync(OUT, { recursive: true })
const tmp = mkdtempSync(join(tmpdir(), 'talk-')), jobs = [], wanted = new Set()
for (const [text, [style, who]] of lines) {
  if (/^\*[^*]+\*$/.test(text)) continue // something done, not said
  const said = SAY.reduce((s, [a, b]) => s.replace(a, b), text).trim()
  for (const [i, k] of [...'mf'].entries()) {
    if (!who.includes(k)) continue
    for (let take = 0; take < VOICES; take++) {
      const name = voiceId(text) + '-' + k + (take ? take + 1 : '') + '.ogg'
      if (wanted.has(name)) throw new Error('two lines share the name ' + name)
      wanted.add(name)
      if (existsSync(OUT + name) && !process.argv.includes('--all')) continue
      jobs.push({ name, said, style: as(STYLE[style][i], TAKES[k][take]), text, edge: soft(STYLE[style][i], k, EDGE_TAKES[take % 3]) })
    }
  }
}
for (const [who, text] of MIC) {
  const name = voiceId(who + text) + '-r.ogg'
  if (wanted.has(name)) continue
  wanted.add(name)
  if (!existsSync(OUT + name) || process.argv.includes('--all')) jobs.push({ name, said: SAY.reduce((s, [a, b]) => s.replace(a, b), text).trim(), style: RADIO[who], text, edge: EDGE_CAST[who] })
}
for (const f of readdirSync(OUT)) if (f.endsWith('.ogg') && !wanted.has(f)) unlinkSync(OUT + f)
// The lines the story has no recording for: beside the recorded ones, and marked as there.
// (Those made here are at 24 kHz; the recorded ones are at 44.1 kHz, and are never touched.)
const standIn = (l) => !/^voice-bar-/.test(l.file) && existsSync(OUT + '../' + l.file) && readFileSync(OUT + '../' + l.file).readUInt32LE(40) === 24000
const BOOK = OUT + '../soundstage.json', silent = JSON.parse(readFileSync(BOOK, 'utf8')).lines.filter((l) => (!l.audio || (process.argv.includes('--all') && standIn(l))) && l.language === 'SA English')
for (const l of silent) {
  const h = parseInt(voiceId(l.id), 36), crowd = CROWD[l.speaker] ?? TEMPERS, k = h % 2
  const style = CAST[l.speaker] ?? as(STYLE[crowd[(h >> 5 >>> 0) % crowd.length]][k], TAKES['mf'[k]][(h >>> 3) % VOICES])
  const temper = STYLE[crowd[(h >> 5 >>> 0) % crowd.length]][k]
  jobs.push({ name: '../' + l.file, said: SAY.reduce((s, [a, b]) => s.replace(a, b), l.text).trim(), style, text: l.text, edge: EDGE_CAST[l.speaker] ?? soft(temper, 'mf'[k], EDGE_TAKES[(h >>> 3) % 3]) })
}
let n = 0
const spoken = ({ edge, text }) => join(CACHE, createHash('sha1').update(edge[0] + '|' + plain(text)).digest('hex').slice(0, 20) + '.mp3')
if (EDGE && jobs.length) {
  const list = join(tmp, 'jobs.json')
  writeFileSync(list, JSON.stringify(jobs.map((j) => ({ voice: j.edge[0], text: plain(j.text) }))))
  spawnSync(PY, [fileURLToPath(new URL('edge_voices.py', import.meta.url)), list, CACHE], { stdio: 'inherit' })
  const lost = jobs.filter((j) => !existsSync(spoken(j)))
  if (lost.length) { rmSync(tmp, { recursive: true }); throw new Error(lost.length + ' lines could not be fetched. Run it again (what came is kept), or use --flite') }
}
const make = ({ name, said, style, edge, text }, slot) => new Promise((done, fail) => {
  const [voice, pitch, tempo, more, tract] = EDGE ? edge : style
  const file = join(tmp, slot + '.txt')
  writeFileSync(file, said)
  const chain = ['aresample=44100', 'rubberband=pitch=' + pitch + ':tempo=' + tempo, tract && 'asetrate=' + round(44100 * tract) + ',aresample=44100,rubberband=pitch=' + 1 / tract + ':tempo=' + 1 / tract + ':formant=preserved', more, 'highpass=f=100', 'acompressor=threshold=0.15:ratio=4:makeup=2', 'silenceremove=start_periods=1:start_threshold=-45dB', 'areverse,silenceremove=start_periods=1:start_silence=0.08:start_threshold=-45dB,areverse', 'loudnorm=I=-17:TP=-2', 'aresample=24000'].filter(Boolean).join(',')
  execFile('ffmpeg', ['-v', 'error', '-y', ...(EDGE ? ['-i', spoken({ edge, text })] : ['-f', 'lavfi', '-i', "flite=voice=" + voice + ":textfile='" + file + "'"]), '-af', chain, '-ac', '1', ...(name.startsWith('../') ? ['-c:a', 'libvorbis', '-q:a', '1'] : ['-c:a', 'libopus', '-b:a', '24k']), OUT + name], (err) => (err ? fail(err) : (n++, done())))
})
await Promise.all([0, 1, 2, 3, 4, 5].map(async (slot) => { while (jobs.length) await make(jobs.pop(), slot) }))
rmSync(tmp, { recursive: true })
if (silent.length) {
  // Read again: somebody may have changed it meanwhile.
  let book = readFileSync(BOOK, 'utf8')
  for (const l of silent) if (existsSync(OUT + '../' + l.file)) book = book.replace(new RegExp('"audio":(\\s*)false(,\\s*"file":\\s*"' + l.file + '")'), '"audio":$1true$2')
  writeFileSync(BOOK, book)
}
console.log(n + ' made, ' + wanted.size + ' in all, ' + lines.size + ' lines')
