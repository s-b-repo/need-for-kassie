// Pure zero-dependency Cap'n Proto unpacked wire codec, minimal 2-party RPC framing (rpc.capnp),
// and Cloudflare Tunnel registration RPC schema (tunnelrpc/proto/tunnelrpc.capnp).
//
// Verified against github.com/cloudflare/cloudflared tunnelrpc/proto/tunnelrpc.capnp:
//   - interface RegistrationServer @0xf71695ec7fe85497
//       registerConnection       @0 (auth :TunnelAuth, tunnelId :Data, connIndex :UInt8, options :ConnectionOptions) -> (result :ConnectionResponse)
//       unregisterConnection     @1 () -> ()
//       updateLocalConfiguration @2 (config :Data) -> ()
//   - struct TunnelAuth        @0x9496331ab9cd463f
//   - struct ClientInfo        @0x83ced0145b2f114b
//   - struct ConnectionOptions @0xb4bf9861fe035d04
//   - struct ConnectionResponse@0xdbaa9d03d52b62dc
//   - struct ConnectionDetails @0xb5f39f082b9ac18a
//   - struct ConnectionError   @0xf5f383d2785edb86
//
// Security guards:
//   - Hard frame size cap (256 KB) and segment count cap (64) in streaming framer.
//   - Traversal word budget (65,536 words) and recursion depth cap (16) block amplification bombs.
//   - Strict bounds checks on all struct/list/far pointers before reading.

export const MAX_CAPNP_MESSAGE_BYTES = 262_144
export const MAX_CAPNP_SEGMENTS = 64
export const MAX_TRAVERSAL_WORDS = 65_536
export const MAX_POINTER_DEPTH = 16

export const REGISTRATION_SERVER_INTERFACE_ID = 0xf71695ec7fe85497n
export const METHOD_REGISTER_CONNECTION = 0
export const METHOD_UNREGISTER_CONNECTION = 1
export const METHOD_UPDATE_LOCAL_CONFIG = 2

// rpc.capnp Message union tags
export const MSG_UNIMPLEMENTED = 0
export const MSG_ABORT = 1
export const MSG_CALL = 2
export const MSG_RETURN = 3
export const MSG_FINISH = 4
export const MSG_RESOLVE = 5
export const MSG_RELEASE = 6
export const MSG_DISEMBARGO = 7
export const MSG_BOOTSTRAP = 8

// rpc.capnp MessageTarget union tags
export const TARGET_IMPORTED_CAP = 0
export const TARGET_PROMISED_ANSWER = 1

// rpc.capnp Return union tags
export const RETURN_RESULTS = 0
export const RETURN_EXCEPTION = 1
export const RETURN_CANCELED = 2
export const RETURN_RESULTS_SENT_ELSEWHERE = 3
export const RETURN_TAKE_FROM_OTHER_QUESTION = 4
export const RETURN_ACCEPT_FROM_THIRD_PARTY = 5

// tunnelrpc.capnp ConnectionResponse.result union tags
export const CONN_RESP_ERROR = 0
export const CONN_RESP_DETAILS = 1

const UUID_RE = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i

export function uuidToBytes(uuid) {
  if (Buffer.isBuffer(uuid)) {
    if (uuid.length !== 16) throw new TypeError('capnp: uuid Buffer must be 16 bytes')
    return Buffer.from(uuid)
  }
  if (typeof uuid !== 'string' || !UUID_RE.test(uuid)) {
    throw new TypeError('capnp: invalid UUID string')
  }
  return Buffer.from(uuid.replace(/-/g, ''), 'hex')
}

export function bytesToUuid(buf) {
  if (!Buffer.isBuffer(buf) || buf.length !== 16) return null
  const hex = buf.toString('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

// ---- Segment Message Builder (Single-Segment Unpacked) -------------------------------------------

export function createMessageBuilder(initialWords = 64) {
  let buf = Buffer.alloc(Math.max(8, initialWords) * 8)
  let usedWords = 1 // word 0 holds the root pointer

  function ensureWords(total) {
    const needBytes = total * 8
    if (needBytes > MAX_CAPNP_MESSAGE_BYTES - 8) {
      throw new RangeError('capnp: message exceeds MAX_CAPNP_MESSAGE_BYTES')
    }
    if (needBytes <= buf.length) return
    let nextLen = buf.length
    while (nextLen < needBytes) nextLen *= 2
    const grown = Buffer.alloc(Math.min(nextLen, MAX_CAPNP_MESSAGE_BYTES))
    buf.copy(grown, 0, 0, usedWords * 8)
    buf = grown
  }

  function allocWords(n) {
    if (!Number.isInteger(n) || n < 0) throw new RangeError('capnp: invalid word count')
    const start = usedWords
    ensureWords(start + n)
    usedWords = start + n
    return start
  }

  function writeStructPtr(ptrWord, targetWord, dataWords, ptrWords) {
    const rel = targetWord - (ptrWord + 1)
    const lo = (rel << 2) >>> 0
    const hi = ((dataWords & 0xffff) | ((ptrWords & 0xffff) << 16)) >>> 0
    const off = ptrWord * 8
    buf.writeUInt32LE(lo, off)
    buf.writeUInt32LE(hi, off + 4)
  }

  function writeListPtr(ptrWord, targetWord, elemSize, count) {
    const rel = targetWord - (ptrWord + 1)
    const lo = (((rel << 2) | 1) >>> 0)
    const hi = ((elemSize & 7) | ((count << 3) >>> 0)) >>> 0
    const off = ptrWord * 8
    buf.writeUInt32LE(lo, off)
    buf.writeUInt32LE(hi, off + 4)
  }

  function writeBytesAtPtr(ptrWord, rawBuf) {
    const raw = Buffer.isBuffer(rawBuf) ? rawBuf : Buffer.from(rawBuf)
    const words = Math.ceil(raw.length / 8)
    const start = allocWords(words)
    if (raw.length > 0) raw.copy(buf, start * 8)
    writeListPtr(ptrWord, start, 2, raw.length)
  }

  function makeStruct(baseWord, dataWords, ptrWords) {
    const dataByteBase = baseWord * 8
    const dataByteLen = dataWords * 8
    const ptrWordBase = baseWord + dataWords

    function checkData(byteOff, size) {
      if (byteOff < 0 || byteOff + size > dataByteLen) {
        throw new RangeError(`capnp: data write out of bounds (${byteOff}+${size} > ${dataByteLen})`)
      }
    }
    function checkPtr(ptrIdx) {
      if (!Number.isInteger(ptrIdx) || ptrIdx < 0 || ptrIdx >= ptrWords) {
        throw new RangeError(`capnp: pointer index out of bounds (${ptrIdx} >= ${ptrWords})`)
      }
      return ptrWordBase + ptrIdx
    }

    return {
      baseWord,
      dataWords,
      ptrWords,
      setUint8(byteOff, val) {
        checkData(byteOff, 1)
        buf.writeUInt8(val & 0xff, dataByteBase + byteOff)
      },
      setUint16(byteOff, val) {
        checkData(byteOff, 2)
        buf.writeUInt16LE(val & 0xffff, dataByteBase + byteOff)
      },
      setUint32(byteOff, val) {
        checkData(byteOff, 4)
        buf.writeUInt32LE(val >>> 0, dataByteBase + byteOff)
      },
      setUint64(byteOff, val) {
        checkData(byteOff, 8)
        buf.writeBigUInt64LE(typeof val === 'bigint' ? val : BigInt(val), dataByteBase + byteOff)
      },
      setInt64(byteOff, val) {
        checkData(byteOff, 8)
        buf.writeBigInt64LE(typeof val === 'bigint' ? val : BigInt(val), dataByteBase + byteOff)
      },
      setBool(bitOff, val, defaultVal = false) {
        const byteOff = bitOff >> 3
        checkData(byteOff, 1)
        const bit = 1 << (bitOff & 7)
        const wireOn = Boolean(val) !== Boolean(defaultVal)
        const idx = dataByteBase + byteOff
        if (wireOn) buf[idx] |= bit
        else buf[idx] &= ~bit
      },
      initStruct(ptrIdx, subDataWords, subPtrWords) {
        const pw = checkPtr(ptrIdx)
        const target = allocWords(subDataWords + subPtrWords)
        writeStructPtr(pw, target, subDataWords, subPtrWords)
        return makeStruct(target, subDataWords, subPtrWords)
      },
      setData(ptrIdx, data) {
        const pw = checkPtr(ptrIdx)
        writeBytesAtPtr(pw, data)
      },
      setText(ptrIdx, text) {
        const pw = checkPtr(ptrIdx)
        writeBytesAtPtr(pw, Buffer.from(String(text ?? '') + '\0', 'utf8'))
      },
      setTextList(ptrIdx, items) {
        const pw = checkPtr(ptrIdx)
        const list = Array.isArray(items) ? items : []
        const listStart = allocWords(list.length)
        writeListPtr(pw, listStart, 6, list.length)
        for (let i = 0; i < list.length; i++) {
          writeBytesAtPtr(listStart + i, Buffer.from(String(list[i] ?? '') + '\0', 'utf8'))
        }
      },
      setEmptyPointerList(ptrIdx) {
        const pw = checkPtr(ptrIdx)
        writeListPtr(pw, usedWords, 6, 0)
      },
    }
  }

  function initRoot(dataWords, ptrWords) {
    const target = allocWords(dataWords + ptrWords)
    writeStructPtr(0, target, dataWords, ptrWords)
    return makeStruct(target, dataWords, ptrWords)
  }

  function toBuffer() {
    const header = Buffer.alloc(8)
    header.writeUInt32LE(0, 0) // 1 segment -> count - 1 = 0
    header.writeUInt32LE(usedWords, 4)
    return Buffer.concat([header, buf.subarray(0, usedWords * 8)])
  }

  return { initRoot, toBuffer, get words() { return usedWords } }
}

// ---- Multi-Segment Safe Unpacked Message Reader --------------------------------------------------

export function parseMessage(frameBuf, { maxMessageBytes = MAX_CAPNP_MESSAGE_BYTES } = {}) {
  const buf = Buffer.isBuffer(frameBuf) ? frameBuf : frameBuf instanceof Uint8Array ? Buffer.from(frameBuf) : null
  if (!buf || buf.length < 16 || buf.length > maxMessageBytes) {
    throw new RangeError('capnp: invalid frame size')
  }
  const segCount = buf.readUInt32LE(0) + 1
  if (segCount < 1 || segCount > MAX_CAPNP_SEGMENTS) {
    throw new RangeError('capnp: invalid segment count')
  }
  const headerBytes = ((1 + segCount + 1) & ~1) * 4
  if (buf.length < headerBytes) {
    throw new RangeError('capnp: truncated segment table')
  }

  const segments = []
  let offset = headerBytes
  for (let i = 0; i < segCount; i++) {
    const words = buf.readUInt32LE(4 + i * 4)
    const bytes = words * 8
    if (offset + bytes > buf.length) {
      throw new RangeError('capnp: truncated segment data')
    }
    segments.push(buf.subarray(offset, offset + bytes))
    offset += bytes
  }
  if (segments.length === 0 || segments[0].length < 8) {
    throw new RangeError('capnp: empty root segment')
  }

  let budget = MAX_TRAVERSAL_WORDS
  function spend(words) {
    budget -= Math.max(1, words)
    if (budget < 0) throw new RangeError('capnp: traversal limit exceeded')
  }

  function resolvePointer(segIdx, ptrWord, depth) {
    if (depth > MAX_POINTER_DEPTH) throw new RangeError('capnp: pointer depth exceeded')
    const seg = segments[segIdx]
    if (!seg || ptrWord < 0 || (ptrWord + 1) * 8 > seg.length) return null
    const off = ptrWord * 8
    const lo = seg.readUInt32LE(off)
    const hi = seg.readUInt32LE(off + 4)
    if (lo === 0 && hi === 0) return null
    const tag = lo & 3
    if (tag === 2) {
      // Far pointer (single or double far)
      const doubleFar = ((lo >>> 2) & 1) === 1
      const padWord = lo >>> 3
      const targetSegIdx = hi >>> 0
      const targetSeg = segments[targetSegIdx]
      if (!targetSeg) return null
      spend(1)
      if (!doubleFar) {
        return resolvePointer(targetSegIdx, padWord, depth + 1)
      }
      if ((padWord + 2) * 8 > targetSeg.length) return null
      const farLo = targetSeg.readUInt32LE(padWord * 8)
      const farHi = targetSeg.readUInt32LE(padWord * 8 + 4)
      if ((farLo & 3) !== 2 || ((farLo >>> 2) & 1) !== 0) return null
      const finalSegIdx = farHi >>> 0
      const finalWord = farLo >>> 3
      const tagLo = targetSeg.readUInt32LE((padWord + 1) * 8)
      const tagHi = targetSeg.readUInt32LE((padWord + 1) * 8 + 4)
      return { segIdx: finalSegIdx, targetWord: finalWord, tag: tagLo & 3, hi: tagHi, depth: depth + 1 }
    }
    const rel = lo >> 2 // signed 30-bit arithmetic shift
    const targetWord = ptrWord + 1 + rel
    return { segIdx, targetWord, tag, hi, depth }
  }

  function readStructAt(segIdx, ptrWord, depth = 0) {
    const p = resolvePointer(segIdx, ptrWord, depth)
    if (!p || p.tag !== 0) return null
    const seg = segments[p.segIdx]
    const dataWords = p.hi & 0xffff
    const ptrWords = (p.hi >>> 16) & 0xffff
    const totalWords = dataWords + ptrWords
    if (p.targetWord < 0 || (p.targetWord + totalWords) * 8 > seg.length) return null
    spend(totalWords)
    return makeStructReader(p.segIdx, p.targetWord, dataWords, ptrWords, p.depth + 1)
  }

  function readListBytesAt(segIdx, ptrWord, depth = 0) {
    const p = resolvePointer(segIdx, ptrWord, depth)
    if (!p || p.tag !== 1) return null
    const elemSize = p.hi & 7
    const count = p.hi >>> 3
    if (elemSize !== 2) return null
    const seg = segments[p.segIdx]
    const byteStart = p.targetWord * 8
    if (byteStart < 0 || byteStart + count > seg.length) return null
    spend(Math.ceil(count / 8))
    return Buffer.from(seg.subarray(byteStart, byteStart + count))
  }

  function readTextAt(segIdx, ptrWord, depth = 0) {
    const raw = readListBytesAt(segIdx, ptrWord, depth)
    if (!raw || raw.length === 0) return ''
    const end = raw[raw.length - 1] === 0 ? raw.length - 1 : raw.length
    return raw.subarray(0, end).toString('utf8')
  }

  function readTextListAt(segIdx, ptrWord, depth = 0) {
    const p = resolvePointer(segIdx, ptrWord, depth)
    if (!p || p.tag !== 1) return []
    const elemSize = p.hi & 7
    const count = p.hi >>> 3
    if (elemSize !== 6) return []
    const seg = segments[p.segIdx]
    if (p.targetWord < 0 || (p.targetWord + count) * 8 > seg.length) return []
    spend(count)
    const out = []
    for (let i = 0; i < count; i++) {
      out.push(readTextAt(p.segIdx, p.targetWord + i, p.depth + 1))
    }
    return out
  }

  function makeStructReader(segIdx, baseWord, dataWords, ptrWords, depth) {
    const seg = segments[segIdx]
    const dataBase = baseWord * 8
    const dataLen = dataWords * 8
    const ptrBase = baseWord + dataWords

    return {
      dataWords,
      ptrWords,
      getUint8(byteOff) {
        return byteOff >= 0 && byteOff + 1 <= dataLen ? seg.readUInt8(dataBase + byteOff) : 0
      },
      getUint16(byteOff) {
        return byteOff >= 0 && byteOff + 2 <= dataLen ? seg.readUInt16LE(dataBase + byteOff) : 0
      },
      getUint32(byteOff) {
        return byteOff >= 0 && byteOff + 4 <= dataLen ? seg.readUInt32LE(dataBase + byteOff) : 0
      },
      getUint64(byteOff) {
        return byteOff >= 0 && byteOff + 8 <= dataLen ? seg.readBigUInt64LE(dataBase + byteOff) : 0n
      },
      getInt64(byteOff) {
        return byteOff >= 0 && byteOff + 8 <= dataLen ? seg.readBigInt64LE(dataBase + byteOff) : 0n
      },
      getBool(bitOff, defaultVal = false) {
        const byteOff = bitOff >> 3
        const raw = byteOff >= 0 && byteOff + 1 <= dataLen ? ((seg[dataBase + byteOff] >>> (bitOff & 7)) & 1) === 1 : false
        return defaultVal ? !raw : raw
      },
      getStruct(ptrIdx) {
        if (!Number.isInteger(ptrIdx) || ptrIdx < 0 || ptrIdx >= ptrWords) return null
        return readStructAt(segIdx, ptrBase + ptrIdx, depth)
      },
      getData(ptrIdx) {
        if (!Number.isInteger(ptrIdx) || ptrIdx < 0 || ptrIdx >= ptrWords) return Buffer.alloc(0)
        return readListBytesAt(segIdx, ptrBase + ptrIdx, depth) ?? Buffer.alloc(0)
      },
      getText(ptrIdx) {
        if (!Number.isInteger(ptrIdx) || ptrIdx < 0 || ptrIdx >= ptrWords) return ''
        return readTextAt(segIdx, ptrBase + ptrIdx, depth)
      },
      getTextList(ptrIdx) {
        if (!Number.isInteger(ptrIdx) || ptrIdx < 0 || ptrIdx >= ptrWords) return []
        return readTextListAt(segIdx, ptrBase + ptrIdx, depth)
      },
    }
  }

  const root = readStructAt(0, 0, 0)
  if (!root) throw new Error('capnp: invalid root struct pointer')
  return { segments, root }
}

// ---- Incremental Streaming Unpacked Message Framer -----------------------------------------------

export function createStreamFramer(onMessage, { maxMessageBytes = MAX_CAPNP_MESSAGE_BYTES, onError } = {}) {
  let stash = Buffer.alloc(0)
  let failed = false

  function fail(reason) {
    failed = true
    stash = Buffer.alloc(0)
    try { onError?.(new Error(`capnp: ${reason}`)) } catch {}
  }

  function push(chunk) {
    if (failed) return
    const incoming = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    if (incoming.length === 0) return
    if (stash.length + incoming.length > maxMessageBytes * 2) {
      return fail('buffer-overflow')
    }
    stash = stash.length ? Buffer.concat([stash, incoming]) : incoming

    while (stash.length >= 8 && !failed) {
      const segCount = stash.readUInt32LE(0) + 1
      if (segCount < 1 || segCount > MAX_CAPNP_SEGMENTS) {
        return fail('invalid-segment-count')
      }
      const headerBytes = ((1 + segCount + 1) & ~1) * 4
      if (stash.length < headerBytes) break

      let totalWords = 0
      for (let i = 0; i < segCount; i++) {
        totalWords += stash.readUInt32LE(4 + i * 4)
      }
      const totalBytes = headerBytes + totalWords * 8
      if (totalWords < 1 || totalBytes > maxMessageBytes) {
        return fail('invalid-message-size')
      }
      if (stash.length < totalBytes) break

      const frame = Buffer.from(stash.subarray(0, totalBytes))
      stash = stash.length === totalBytes ? Buffer.alloc(0) : Buffer.from(stash.subarray(totalBytes))
      try { onMessage(frame) } catch (e) { try { onError?.(e) } catch {} }
    }
  }

  function reset() {
    stash = Buffer.alloc(0)
    failed = false
  }

  return { push, reset }
}

// ---- rpc.capnp + tunnelrpc.capnp High-Level Builders & Parsers -----------------------------------

export function encodeBootstrap(questionId = 0) {
  const b = createMessageBuilder(16)
  const msg = b.initRoot(1, 1)
  msg.setUint16(0, MSG_BOOTSTRAP)
  const boot = msg.initStruct(0, 1, 1)
  boot.setUint32(0, questionId >>> 0)
  return b.toBuffer()
}

export function encodeFinish(questionId, { releaseResultCaps = true } = {}) {
  const b = createMessageBuilder(16)
  const msg = b.initRoot(1, 1)
  msg.setUint16(0, MSG_FINISH)
  const fin = msg.initStruct(0, 1, 0)
  fin.setUint32(0, questionId >>> 0)
  fin.setBool(32, releaseResultCaps, true)
  fin.setBool(33, true, true)
  return b.toBuffer()
}

export function encodeUnimplemented(tag = MSG_CALL) {
  const b = createMessageBuilder(16)
  const msg = b.initRoot(1, 1)
  msg.setUint16(0, MSG_UNIMPLEMENTED)
  const inner = msg.initStruct(0, 1, 1)
  inner.setUint16(0, tag & 0xffff)
  return b.toBuffer()
}

export function encodeCall({
  questionId,
  bootstrapQuestionId = 0,
  importedCap = null,
  interfaceId,
  methodId,
  writeParams = null,
}) {
  const b = createMessageBuilder(64)
  const msg = b.initRoot(1, 1)
  msg.setUint16(0, MSG_CALL)
  // Call: dataWords=3 (qId@0 u32, methodId@4 u16, sendResultsToTag@6 u16, interfaceId@8 u64, flags@16), ptrWords=3 (target, params, thirdParty)
  const call = msg.initStruct(0, 3, 3)
  call.setUint32(0, questionId >>> 0)
  call.setUint16(4, methodId & 0xffff)
  call.setUint16(6, 0) // sendResultsTo = caller
  call.setUint64(8, interfaceId)

  const target = call.initStruct(0, 1, 1)
  if (importedCap !== null && importedCap !== undefined) {
    target.setUint16(4, TARGET_IMPORTED_CAP)
    target.setUint32(0, importedCap >>> 0)
  } else {
    target.setUint16(4, TARGET_PROMISED_ANSWER)
    const pa = target.initStruct(0, 1, 1)
    pa.setUint32(0, bootstrapQuestionId >>> 0)
    pa.setEmptyPointerList(0)
  }

  const payload = call.initStruct(1, 0, 2)
  if (typeof writeParams === 'function') writeParams(payload)
  payload.setEmptyPointerList(1)
  return b.toBuffer()
}

export function encodeRegisterConnectionCall({
  questionId = 1,
  bootstrapQuestionId = 0,
  accountTag,
  tunnelSecret,
  tunnelId,
  connIndex = 0,
  clientId,
  features = ['serialized_headers'],
  version = 'need-for-kassie-native/1.0',
  arch = `${process.platform}_${process.arch}`,
  originLocalIp = Buffer.from([127, 0, 0, 1]),
  replaceExisting = false,
  compressionQuality = 0,
  numPreviousAttempts = 0,
}) {
  const secretBuf = Buffer.isBuffer(tunnelSecret)
    ? tunnelSecret
    : Buffer.from(String(tunnelSecret ?? ''), 'base64')
  const tunnelIdBuf = uuidToBytes(tunnelId)
  const clientIdBuf = uuidToBytes(clientId)
  const ipBuf = Buffer.isBuffer(originLocalIp) ? originLocalIp : Buffer.from(originLocalIp)

  return encodeCall({
    questionId,
    bootstrapQuestionId,
    interfaceId: REGISTRATION_SERVER_INTERFACE_ID,
    methodId: METHOD_REGISTER_CONNECTION,
    writeParams(payload) {
      // Params: auth@0 ptr0, tunnelId@1 ptr1, connIndex@2 u8@0, options@3 ptr2
      const params = payload.initStruct(0, 1, 3)
      params.setUint8(0, connIndex & 0xff)

      const auth = params.initStruct(0, 0, 2)
      auth.setText(0, accountTag)
      auth.setData(1, secretBuf)

      params.setData(1, tunnelIdBuf)

      const options = params.initStruct(2, 1, 2)
      options.setBool(0, replaceExisting, false)
      options.setUint8(1, compressionQuality & 0xff)
      options.setUint8(2, numPreviousAttempts & 0xff)

      const client = options.initStruct(0, 0, 4)
      client.setData(0, clientIdBuf)
      client.setTextList(1, features)
      client.setText(2, version)
      client.setText(3, arch)

      options.setData(1, ipBuf)
    },
  })
}

export function encodeUnregisterConnectionCall({ questionId = 2, bootstrapQuestionId = 0 } = {}) {
  return encodeCall({
    questionId,
    bootstrapQuestionId,
    interfaceId: REGISTRATION_SERVER_INTERFACE_ID,
    methodId: METHOD_UNREGISTER_CONNECTION,
    writeParams(payload) {
      payload.initStruct(0, 0, 0)
    },
  })
}

export function encodeRegisterConnectionReturn({ answerId = 1, details = null, error = null, exception = null } = {}) {
  const b = createMessageBuilder(64)
  const msg = b.initRoot(1, 1)
  msg.setUint16(0, MSG_RETURN)
  const ret = msg.initStruct(0, 2, 1)
  ret.setUint32(0, answerId >>> 0)
  ret.setBool(32, true, true)

  if (exception) {
    ret.setUint16(6, RETURN_EXCEPTION)
    const ex = ret.initStruct(0, 1, 1)
    ex.setText(0, exception.reason ?? 'rpc-error')
    ex.setUint16(4, exception.type ?? 0)
    return b.toBuffer()
  }

  ret.setUint16(6, RETURN_RESULTS)
  const payload = ret.initStruct(0, 0, 2)
  const results = payload.initStruct(0, 0, 1)
  const resp = results.initStruct(0, 1, 1)

  if (details) {
    resp.setUint16(0, CONN_RESP_DETAILS)
    const d = resp.initStruct(0, 1, 2)
    d.setData(0, uuidToBytes(details.uuid))
    d.setText(1, details.locationName ?? 'JNB')
    d.setBool(0, Boolean(details.tunnelIsRemotelyManaged), false)
  } else {
    resp.setUint16(0, CONN_RESP_ERROR)
    const e = resp.initStruct(0, 2, 1)
    e.setText(0, error?.cause ?? 'registration-rejected')
    e.setInt64(0, BigInt(error?.retryAfterNs ?? 0))
    e.setBool(64, Boolean(error?.shouldRetry), false)
  }
  payload.setEmptyPointerList(1)
  return b.toBuffer()
}

export function encodeEmptyReturn(answerId) {
  const b = createMessageBuilder(16)
  const msg = b.initRoot(1, 1)
  msg.setUint16(0, MSG_RETURN)
  const ret = msg.initStruct(0, 2, 1)
  ret.setUint32(0, answerId >>> 0)
  ret.setBool(32, true, true)
  ret.setUint16(6, RETURN_RESULTS)
  const payload = ret.initStruct(0, 0, 2)
  payload.initStruct(0, 0, 0)
  payload.setEmptyPointerList(1)
  return b.toBuffer()
}

export function decodeRpcMessage(frameBuf) {
  const { root } = parseMessage(frameBuf)
  const tag = root.getUint16(0)

  if (tag === MSG_BOOTSTRAP) {
    const boot = root.getStruct(0)
    return { tag, name: 'bootstrap', questionId: boot?.getUint32(0) ?? 0 }
  }

  if (tag === MSG_FINISH) {
    const fin = root.getStruct(0)
    return {
      tag,
      name: 'finish',
      questionId: fin?.getUint32(0) ?? 0,
      releaseResultCaps: fin ? fin.getBool(32, true) : true,
    }
  }

  if (tag === MSG_ABORT) {
    const ex = root.getStruct(0)
    return { tag, name: 'abort', reason: ex?.getText(0) ?? '', type: ex?.getUint16(4) ?? 0 }
  }

  if (tag === MSG_UNIMPLEMENTED) {
    const inner = root.getStruct(0)
    return { tag, name: 'unimplemented', innerTag: inner?.getUint16(0) ?? 0 }
  }

  if (tag === MSG_CALL) {
    const call = root.getStruct(0)
    if (!call) return { tag, name: 'call', invalid: true }
    const questionId = call.getUint32(0)
    const methodId = call.getUint16(4)
    const interfaceId = call.getUint64(8)
    const targetStruct = call.getStruct(0)
    const targetTag = targetStruct?.getUint16(4) ?? 0
    const target = targetTag === TARGET_PROMISED_ANSWER
      ? { kind: 'promisedAnswer', questionId: targetStruct?.getStruct(0)?.getUint32(0) ?? 0 }
      : { kind: 'importedCap', id: targetStruct?.getUint32(0) ?? 0 }

    const out = { tag, name: 'call', questionId, interfaceId, methodId, target }
    if (interfaceId === REGISTRATION_SERVER_INTERFACE_ID && methodId === METHOD_REGISTER_CONNECTION) {
      const payload = call.getStruct(1)
      const params = payload?.getStruct(0)
      if (params) {
        const auth = params.getStruct(0)
        const options = params.getStruct(2)
        const client = options?.getStruct(0)
        out.registerConnection = {
          auth: {
            accountTag: auth?.getText(0) ?? '',
            tunnelSecret: auth?.getData(1) ?? Buffer.alloc(0),
          },
          tunnelId: bytesToUuid(params.getData(1)),
          tunnelIdBytes: params.getData(1),
          connIndex: params.getUint8(0),
          options: {
            client: {
              clientId: bytesToUuid(client?.getData(0)),
              features: client?.getTextList(1) ?? [],
              version: client?.getText(2) ?? '',
              arch: client?.getText(3) ?? '',
            },
            originLocalIp: options?.getData(1) ?? Buffer.alloc(0),
            replaceExisting: options?.getBool(0, false) ?? false,
            compressionQuality: options?.getUint8(1) ?? 0,
            numPreviousAttempts: options?.getUint8(2) ?? 0,
          },
        }
      }
    }
    return out
  }

  if (tag === MSG_RETURN) {
    const ret = root.getStruct(0)
    if (!ret) return { tag, name: 'return', invalid: true }
    const answerId = ret.getUint32(0)
    const which = ret.getUint16(6)
    if (which === RETURN_EXCEPTION) {
      const ex = ret.getStruct(0)
      return {
        tag,
        name: 'return',
        answerId,
        which,
        ok: false,
        exception: { reason: ex?.getText(0) ?? 'rpc-exception', type: ex?.getUint16(4) ?? 0 },
      }
    }
    if (which === RETURN_CANCELED) {
      return { tag, name: 'return', answerId, which, ok: false, canceled: true }
    }
    if (which === RETURN_RESULTS) {
      const payload = ret.getStruct(0)
      const results = payload?.getStruct(0)
      const resp = results?.getStruct(0)
      if (!resp) return { tag, name: 'return', answerId, which, ok: true, empty: true }
      const respWhich = resp.getUint16(0)
      if (respWhich === CONN_RESP_DETAILS) {
        const d = resp.getStruct(0)
        return {
          tag,
          name: 'return',
          answerId,
          which,
          ok: true,
          details: {
            uuid: bytesToUuid(d?.getData(0)),
            locationName: d?.getText(1) ?? '',
            tunnelIsRemotelyManaged: d?.getBool(0, false) ?? false,
          },
        }
      }
      if (respWhich === CONN_RESP_ERROR) {
        const e = resp.getStruct(0)
        return {
          tag,
          name: 'return',
          answerId,
          which,
          ok: false,
          error: {
            cause: e?.getText(0) ?? 'unknown-error',
            retryAfterNs: e?.getInt64(0) ?? 0n,
            shouldRetry: e?.getBool(64, false) ?? false,
          },
        }
      }
    }
    return { tag, name: 'return', answerId, which, ok: false }
  }

  return { tag, name: 'unknown' }
}
