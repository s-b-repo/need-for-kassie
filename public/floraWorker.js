// Paints the tree atlas (flora.js paintAtlas) off the main thread and hands the pixels back.
import { paintAtlas } from './flora.js'

self.onmessage = (e) => {
  const atlas = paintAtlas(e.data?.seed)
  self.postMessage(atlas.buffer, [atlas.buffer])
}
