// Tells the player when the browser refuses to keep the game's progress, and takes it back when it works again.
import { watchSaves, canKeep } from './accounts.js'

export const TEXT = {
  full: 'Your progress is not being saved. The browser’s storage is full or blocked. Free some space before you close the game.',
  none: 'Your progress will not be kept. This browser blocks storage for the game, so everything is lost when you close it.',
}

export function createSaveWarning(doc = globalThis.document, keeps = canKeep()) {
  let box = null
  const show = (text) => {
    if (!text) { if (box) box.hidden = true; return }
    if (!box) {
      box = doc.createElement('div')
      box.id = 'save-warning'
      box.setAttribute('role', 'alert')
      const words = doc.createElement('span'), close = doc.createElement('button')
      close.textContent = 'Close'
      close.onclick = () => { box.hidden = true }
      box.append(words, close)
      doc.body.append(box)
    }
    box.firstChild.textContent = text
    box.hidden = false
  }
  watchSaves((n) => show(!keeps ? TEXT.none : n ? TEXT.full : ''))
}
