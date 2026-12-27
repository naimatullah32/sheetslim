import { Deflate, Unzip, UnzipInflate, unzipSync } from 'fflate'

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1
  return n
})

/** Lists the parts of the file without unpacking them. */
export function list(bytes) {
  const parts = []
  unzipSync(bytes, {
    filter: ({ name, size, originalSize }) => {
      parts.push({ name, packed: size, size: originalSize })
      return false
    }
  })
  return parts
}

export function readText(bytes, names) {
  const wanted = new Set(names)
  const found = unzipSync(bytes, { filter: (f) => wanted.has(f.name) })
  return Object.fromEntries(Object.entries(found).map(([name, data]) => [name, new TextDecoder().decode(data)]))
}

/** Unpacks one part piece by piece. Sheets can be bigger than the longest string JavaScript allows. */
export function stream(bytes, name, onText) {
  const decoder = new TextDecoder()
  let done = false
  const unzip = new Unzip((file) => {
    if (file.name !== name) return
    file.ondata = (error, data, final) => {
      if (error) throw error
      onText(decoder.decode(data, { stream: !final }), final)
      done ||= final
    }
    file.start()
  })
  unzip.register(UnzipInflate)
  for (let i = 0; i < bytes.length && !done; i += 65536) unzip.push(bytes.subarray(i, i + 65536), i + 65536 >= bytes.length)
  if (!done) throw new Error(`Could not read ${name}`)
}

function join(chunks) {
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0))
  let at = 0
  for (const c of chunks) {
    out.set(c, at)
    at += c.length
  }
  return out
}

function packer() {
  const chunks = []
  let crc = -1
  let size = 0
  const deflate = new Deflate({ level: 9 }, (data) => chunks.push(data))
  return {
    push(data, final = false) {
      for (let i = 0; i < data.length; i++) crc = TABLE[(crc ^ data[i]) & 255] ^ (crc >>> 8)
      size += data.length
      deflate.push(data, final)
    },
    result: () => ({ data: join(chunks), crc: ~crc >>> 0, size })
  }
}

/**
 * Builds a new file. `rewrite` maps a part name to a function that receives a writer for its text.
 * Sizes stand in front of each part and not behind it, because LibreOffice can't open the other way.
 */
export function rebuild(bytes, parts, rewrite) {
  const encoder = new TextEncoder()
  const body = []
  const index = []
  let offset = 0
  for (const { name } of parts) {
    const pack = packer()
    if (rewrite[name]) {
      let buffer = ''
      rewrite[name]((text) => {
        buffer += text
        if (buffer.length > 65536) {
          pack.push(encoder.encode(buffer))
          buffer = ''
        }
      })
      pack.push(encoder.encode(buffer), true)
    } else {
      pack.push(unzipSync(bytes, { filter: (f) => f.name === name })[name], true)
    }
    const { data, crc, size } = pack.result()
    const label = encoder.encode(name)
    const common = (view, at) => {
      view.setUint16(at, 20, true) // version needed
      view.setUint16(at + 2, 0x0800, true) // names are UTF-8
      view.setUint16(at + 4, 8, true) // deflate
      view.setUint16(at + 8, 33, true) // 1 January 1980, as Excel writes it
      view.setUint32(at + 10, crc, true)
      view.setUint32(at + 14, data.length, true)
      view.setUint32(at + 18, size, true)
      view.setUint16(at + 22, label.length, true)
    }
    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034b50, true)
    common(local, 4)
    const central = new DataView(new ArrayBuffer(46))
    central.setUint32(0, 0x02014b50, true)
    central.setUint16(4, 20, true)
    common(central, 6)
    central.setUint32(42, offset, true)
    body.push(new Uint8Array(local.buffer), label, data)
    index.push(new Uint8Array(central.buffer), label)
    offset += 30 + label.length + data.length
  }
  const directory = join(index)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, parts.length, true)
  end.setUint16(10, parts.length, true)
  end.setUint32(12, directory.length, true)
  end.setUint32(16, offset, true)
  return join([...body, directory, new Uint8Array(end.buffer)])
}
