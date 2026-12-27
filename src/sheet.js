// Reads a worksheet row by row, without building a tree of it.

export class Unusual extends Error {}

/**
 * Feeds the sheet through callbacks. head and tail are everything around the rows.
 * `source` calls its argument with pieces of text.
 */
export function walk(source, { head = () => {}, row = () => {}, tail = () => {} }) {
  let state = 'head'
  let text = ''
  let prefix = ''
  source((piece, final) => {
    text += piece
    if (state === 'head') {
      const m = /<((?:\w+:)?)sheetData\s*(\/?)>/.exec(text)
      if (!m) {
        if (final) throw new Unusual('no rows')
        return
      }
      prefix = m[1]
      const end = m.index + m[0].length
      head(text.slice(0, end))
      text = text.slice(end)
      state = m[2] ? 'tail' : 'rows'
    }
    if (state === 'rows') {
      const open = `<${prefix}row`
      const close = `</${prefix}row>`
      let at = 0
      for (;;) {
        while (at < text.length && text.charCodeAt(at) <= 32) at++
        if (text.startsWith(open, at)) {
          const tagEnd = text.indexOf('>', at)
          if (tagEnd < 0) break
          if (text[tagEnd - 1] === '/') {
            row(text.slice(at, tagEnd + 1), '', '')
            at = tagEnd + 1
            continue
          }
          const end = text.indexOf(close, tagEnd)
          if (end < 0) break
          row(text.slice(at, tagEnd + 1), text.slice(tagEnd + 1, end), close)
          at = end + close.length
        } else if (text.startsWith(`</${prefix}sheetData>`, at)) {
          state = 'tail'
          break
        } else if (text.length - at < 40 && !final) {
          break
        } else throw new Unusual('unexpected content between rows')
      }
      text = text.slice(at)
    }
    if (state === 'tail') {
      tail(text)
      text = ''
    } else if (final) throw new Unusual('the sheet ends too early')
  })
}

export const attribute = (tag, name) => new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`).exec(tag)?.[1]

const CELL = /<((?:\w+:)?)c(?=[\s/>])([^>]*?)(?:\/>|>([\s\S]*?)<\/\1c>)/g

/** Calls back with every cell: its place, style, and whether there is anything in it. */
export function cells(inner, callback) {
  CELL.lastIndex = 0
  let end = 0
  for (let m; (m = CELL.exec(inner)); ) {
    if (inner.slice(end, m.index).trim()) throw new Unusual('unexpected content between cells')
    end = CELL.lastIndex
    const ref = attribute(m[2], 'r')
    // Without a name, a cell's place depends on the cells before it.
    if (!ref) throw new Unusual('cells without a name')
    // Anything besides place, style and type may carry meaning, so it counts as content.
    const plain = !m[3]?.trim() && !/\s(?!r\s*=|s\s*=|t\s*=)[\w:]+\s*=/.test(m[2])
    callback({ xml: m[0], column: columnOf(ref), style: Number(attribute(m[2], 's') ?? 0), empty: plain })
  }
  if (inner.slice(end).trim()) throw new Unusual('unexpected content between cells')
}

export function columnOf(ref) {
  let n = 0
  for (let i = 0; i < ref.length; i++) {
    const c = ref.charCodeAt(i) & ~32
    if (c < 65 || c > 90) break
    n = n * 26 + c - 64
  }
  return n
}

export const rowOf = (ref) => Number(/\d+/.exec(ref)?.[0] ?? 0)
