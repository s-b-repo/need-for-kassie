// In-game clip recording: the game's canvas and its sound to an MP4, encoded as it plays with the
// browser's own encoders (WebCodecs), muxed by Mediabunny (vendor-media.js, MPL-2.0). Nothing is
// uploaded; the file is handed to the player as a download.
//
//   const clip = createClipRecorder({ canvas, audio })   audio: the game's AudioContext, or null
//   await clip.start()       false if this machine cannot encode video
//   clip.frame()             right after each frame is drawn (the canvas is only readable then)
//   const file = await clip.stop()   { blob, name, seconds } or null; save(file) downloads it
//   clip.recording, clip.seconds
//
// The video codec is the first of H.264, VP9 and AV1 the machine can encode at the canvas size; the
// sound AAC or Opus. Frames are taken at `fps` (30); a frame the encoder is still busy with is
// skipped, not queued, so a slow machine records a choppier clip rather than a slower game.
import { Output, Mp4OutputFormat, BufferTarget, CanvasSource, MediaStreamAudioTrackSource, QUALITY_HIGH, QUALITY_MEDIUM, getFirstEncodableVideoCodec, getFirstEncodableAudioCodec } from './vendor-media.js'

export const LIMIT = 180 // seconds: a clip stops itself after three minutes

export const clipName = (when = new Date()) => {
  const p = (n) => String(n).padStart(2, '0')
  return `need-for-kassie-${when.getFullYear()}-${p(when.getMonth() + 1)}-${p(when.getDate())}-${p(when.getHours())}${p(when.getMinutes())}${p(when.getSeconds())}.mp4`
}

// Which frame slot a time falls in, so frames are taken at most `fps` times a second.
export const slotOf = (seconds, fps) => Math.floor(seconds * fps + 1e-6)

export function createClipRecorder({ canvas, audio = null, fps = 30, limit = LIMIT, now = () => performance.now(), onLimit = null }) {
  let output = null, video = null, tap = null, t0 = 0, last = -1, pending = false, starting = false, stopping = null
  const out = {
    get recording() { return !!output && !stopping },
    get seconds() { return output ? (now() - t0) / 1000 : 0 },
    async start() {
      if (output || starting) return false
      starting = true
      try {
        const size = { width: canvas.width & ~1, height: canvas.height & ~1 }
        const codec = await getFirstEncodableVideoCodec(['avc', 'vp9', 'av1'], { ...size, quality: QUALITY_HIGH })
        if (!codec) return false
        const o = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() })
        video = new CanvasSource(canvas, { codec, bitrate: QUALITY_HIGH, keyFrameInterval: 2, sizeChangeBehavior: 'contain' })
        o.addVideoTrack(video, { frameRate: fps })
        if (audio?.createMediaStreamDestination && audio.destination) {
          const sound = await getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: 2, sampleRate: audio.sampleRate })
          if (sound) {
            tap = audio.createMediaStreamDestination()
            audio.destination.connect(tap)
            const track = tap.stream.getAudioTracks()[0]
            o.addAudioTrack(new MediaStreamAudioTrackSource(track, { codec: sound, bitrate: QUALITY_MEDIUM }, { timestampBase: 'zero' }))
          }
        }
        await o.start()
        output = o
        t0 = now()
        last = -1
        return true
      } finally {
        starting = false
      }
    },
    frame() {
      if (!output || stopping || pending) return
      const t = (now() - t0) / 1000
      if (t >= limit) {
        onLimit?.()
        return
      }
      const slot = slotOf(t, fps)
      if (slot <= last) return
      last = slot
      pending = true
      video.add(slot / fps, 1 / fps).catch(() => {}).finally(() => { pending = false })
    },
    stop() {
      if (!output) return Promise.resolve(null)
      if (stopping) return stopping
      const o = output, seconds = out.seconds
      stopping = (async () => {
        try {
          await o.finalize()
          return { blob: new Blob([o.target.buffer], { type: 'video/mp4' }), name: clipName(), seconds }
        } catch (e) {
          console.warn('clip', e)
          return null
        } finally {
          try { tap && audio.destination.disconnect(tap) } catch {}
          tap?.stream.getTracks().forEach((t) => t.stop())
          output = video = tap = null
          stopping = null
        }
      })()
      return stopping
    },
  }
  return out
}

// Hand the clip to the player as a download.
export function save(file, doc = document) {
  if (!file) return
  const url = URL.createObjectURL(file.blob)
  const a = doc.createElement('a')
  a.href = url
  a.download = file.name
  doc.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
