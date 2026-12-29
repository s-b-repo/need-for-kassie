// Bencoding (BitTorrent's wire format), for the DHT. Strings decode to Buffers, dictionary keys to
// latin1 strings. decode() is strict and bounded, because every packet comes from a stranger:
// it throws on trailing bytes, non-canonical integers, runaway nesting or too many items.
export function encode(v) {
  const parts = []
  const put = (x) => {
    if (Buffer.isBuffer(x) || x instanceof Uint8Array) { parts.push(Buffer.from(String(x.length) + ':'), Buffer.from(x)); return }
    if (typeof x === 'string') { const b = Buffer.from(x); parts.push(Buffer.from(b.length + ':'), b); return }
    if (typeof x === 'number') {
      if (!Number.isSafeInteger(x)) throw new TypeError('bencode: integers only')
      parts.push(Buffer.from('i' + x + 'e')); return
    }
    if (Array.isArray(x)) { parts.push(Buffer.from('l')); x.forEach(put); parts.push(Buffer.from('e')); return }
    if (x && typeof x === 'object') {
      parts.push(Buffer.from('d'))
      for (const k of Object.keys(x).filter((k) => x[k] !== undefined).sort()) { put(k); put(x[k]) }
      parts.push(Buffer.from('e')); return
    }
    throw new TypeError('bencode: cannot encode ' + typeof x)
  }
  put(v)
  return Buffer.concat(parts)
}

export function decode(buf, { maxDepth = 12, maxItems = 2048 } = {}) {
  let i = 0, items = 0
  const fail = (why) => { throw new Error('bencode: ' + why) }
  if (!Buffer.isBuffer(buf) || buf.length === 0) fail('empty or invalid input')
  const read = (depth) => {
    if (depth > maxDepth) fail('too deep')
    if (++items > maxItems) fail('too many items')
    const c = buf[i]
    if (c === 0x69) { // i<int>e
      const end = buf.indexOf(0x65, i)
      if (end < 0) fail('open integer')
      const s = buf.toString('latin1', i + 1, end)
      if (!/^(0|-?[1-9]\d{0,15})$/.test(s)) fail('bad integer')
      i = end + 1
      return Number(s)
    }
    if (c === 0x6c) { // l...e
      i++
      const out = []
      while (buf[i] !== 0x65) { if (i >= buf.length) fail('open list'); out.push(read(depth + 1)) }
      i++
      return out
    }
    if (c === 0x64) { // d...e
      i++
      const out = Object.create(null)
      while (buf[i] !== 0x65) {
        if (i >= buf.length) fail('open dict')
        const k = read(depth + 1)
        if (!Buffer.isBuffer(k)) fail('dict key not a string')
        out[k.toString('latin1')] = read(depth + 1)
      }
      i++
      return out
    }
    if (c >= 0x30 && c <= 0x39) { // <len>:<bytes>
      const colon = buf.indexOf(0x3a, i)
      if (colon < 0 || colon - i > 6) fail('bad string length')
      const s = buf.toString('latin1', i, colon)
      if (!/^(0|[1-9]\d*)$/.test(s)) fail('bad string length')
      const n = Number(s), start = colon + 1
      if (start + n > buf.length) fail('string past the end')
      i = start + n
      return buf.subarray(start, start + n)
    }
    fail('unexpected byte ' + c)
  }
  const v = read(0)
  if (i !== buf.length) fail('trailing bytes')
  return v
}
