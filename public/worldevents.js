// The world interactivity side of the online mesh (net/bridge.mjs): this page hears the
// world-level messages for its map and routes them.
//
//   import { createWorldEvents } from './worldevents.js'
//   const worldEvents = createWorldEvents({ online, events, onStart })
//     online  game.js's online hook { send, on, off, ... }: the listener receives every mesh-*
//            message (the same funnel as netplay.js)
//     events  map of event type -> handler; unknown event types are ignored. At least one handler.
//     onStart called once with the world's shared start pose { x, z }
//   worldEvents.dispose()  remove the listener (world.js, when free roam is left)
//
// mesh-world carries the map stamp (this machine's, the third ':'-part of the bridge's compat)
// and the world's shared start. mesh-world-event is broadcast to every member of the sender's
// world; it is handled only when its map matches ours (map hashes gate the event). mesh-start is
// the create-time notice, to the creator, and also carries the start.
// The event payload is the sender's own object; the handler gets (event, ctx) with
// ctx = { map, from, event }.
export const DEFAULT_EVENTS = {
  // At least one handler ships with the module: a world event the local copy only records.
  note: () => {}
}

export function createWorldEvents({ online, events, onStart }) {
  const handlers = events ?? DEFAULT_EVENTS
  let ownMap = null
  let startDone = false
  const handleStart = (start) => {
    if (startDone || !start || typeof start !== 'object') return
    startDone = true
    if (typeof onStart === 'function') onStart(start)
  }
  const onMessage = (m) => {
    if (!m || typeof m !== 'object') return
    if (m.type === 'mesh-world') {
      if (typeof m.map === 'string') ownMap = m.map
      if (m.start) handleStart(m.start)
      return
    }
    if (m.type === 'mesh-start') {
      if (m.start) handleStart(m.start)
      return
    }
    if (m.type !== 'mesh-world-event') return
    if (ownMap === null || m.map !== ownMap) return
    const ev = m.event
    if (!ev || typeof ev !== 'object' || typeof ev.type !== 'string' || !ev.type) return
    const handler = handlers[ev.type]
    if (typeof handler !== 'function') return
    handler(ev, { map: m.map, from: m.from, event: ev })
  }
  if (online && typeof online.on === 'function') online.on(onMessage)
  return { dispose: () => { if (online && typeof online.off === 'function') online.off(onMessage) } }
}
