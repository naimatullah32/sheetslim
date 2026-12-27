import { readLooks } from './looks.js'
import { Unusual, attribute, cells, columnOf, rowOf, walk } from './sheet.js'
import { list, readText, rebuild, stream } from './zip.js'

/** Formatted rows and columns that stay below and beside the data, for lists that are still being filled in. */
export const KEEP_ROWS = 1000
export const KEEP_COLUMNS = 50

export class SheetslimError extends Error {}

function open(bytes) {
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new SheetslimError('This is an old .xls file, or an Excel file with a password. Save it as .xlsx without a password first.')
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new SheetslimError('This is not an Excel file.')
  let parts
  try {
    parts = list(bytes)
  } catch {
    throw new SheetslimError('This file is damaged and could not be opened.')
  }
  const has = (name) => parts.some((p) => p.name === name)
  if (has('xl/workbook.bin')) throw new SheetslimError('.xlsb files are not supported. Save it as .xlsx first.')
  if (!has('xl/workbook.xml')) throw new SheetslimError('This is not an Excel file.')
  if (parts.some((p) => p.name.startsWith('_xmlsignatures/'))) throw new SheetslimError('This file is digitally signed. Any change would break the signature.')
  return parts
}

function target(from, link) {
  if (link.startsWith('/')) return link.slice(1)
  const path = from.split('/').slice(0, -1)
  for (const step of link.split('/')) {
    if (step === '..') path.pop()
    else if (step !== '.') path.push(step)
  }
  return path.join('/')
}

const relsOf = (name) => name.replace(/([^/]+)$/, '_rels/$1.rels')

function links(bytes, name) {
  const xml = readText(bytes, [relsOf(name)])[relsOf(name)] ?? ''
  return (xml.match(/<(?:\w+:)?Relationship\s[^>]*>/g) ?? [])
    .filter((r) => attribute(r, 'TargetMode') !== 'External')
    .map((r) => ({ id: attribute(r, 'Id'), type: attribute(r, 'Type')?.split('/').pop(), name: target(name, attribute(r, 'Target') ?? '') }))
}

const unescape = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(n)).replace(/&amp;/g, '&')

function sheetsOf(bytes, parts) {
  const book = readText(bytes, ['xl/workbook.xml'])['xl/workbook.xml']
  const known = Object.fromEntries(links(bytes, 'xl/workbook.xml').filter((l) => l.type === 'worksheet').map((l) => [l.id, l.name]))
  return (book.match(/<(?:\w+:)?sheet\s[^>]*>/g) ?? [])
    .map((s) => ({ title: unescape(attribute(s, 'name') ?? ''), name: known[attribute(s, '(?:\\w+:)?id')] }))
    .filter((s) => s.name && parts.some((p) => p.name === s.name))
}

/** A fingerprint of everything a sheet contains, so that before and after can be compared. */
function fingerprint(bytes, name) {
  let a = 0x811c9dc5
  let b = 0x1000193
  let count = 0
  const add = (text) => {
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i)
      a = Math.imul(a ^ c, 0x01000193)
      b = Math.imul(b + c, 0x5bd1e995) ^ (b >>> 13)
    }
  }
  walk((onText) => stream(bytes, name, onText), {
    head: (text) => add(text.replace(/<(?:\w+:)?dimension\s[^>]*>/, '')),
    row: (_, inner) => cells(inner, (cell) => {
      if (cell.empty) return
      add(cell.xml)
      count++
    }),
    tail: add
  })
  return { count, mark: `${a >>> 0}-${b >>> 0}-${count}` }
}

/** First pass: how far does the real content go? */
function measure(bytes, name) {
  const info = { row: 0, column: 0, columns: [], guarded: false, cells: 0, empty: 0 }
  let end = ''
  let previous = 0
  walk((onText) => stream(bytes, name, onText), {
    head: (text) => {
      for (const col of text.match(/<(?:\w+:)?col\s[^>]*>/g) ?? []) {
        info.columns.push({ from: Number(attribute(col, 'min')), to: Number(attribute(col, 'max')), style: Number(attribute(col, 'style') ?? 0) })
      }
    },
    row: (tag, inner) => {
      const row = Number(attribute(tag, 'r'))
      if (!row || row <= previous) throw new Unusual('rows without a number, or out of order')
      previous = row
      cells(inner, (cell) => {
        if (cell.empty) return void info.empty++
        info.cells++
        info.row = row
        if (cell.column > info.column) info.column = cell.column
      })
    },
    tail: (text) => (end += text)
  })
  info.guarded = /<(?:\w+:)?sheetProtection(?=\s)[^>]*\ssheet\s*=\s*["'](?:1|true)/.test(end)
  const cover = (ref) => {
    const last = ref.split(':').pop().replaceAll('$', '')
    info.row = Math.max(info.row, rowOf(last))
    info.column = Math.max(info.column, columnOf(last))
  }
  for (const m of end.match(/<(?:\w+:)?mergeCell\s[^>]*>/g) ?? []) cover(attribute(m, 'ref') ?? '')
  // Tables and pictures count as content too: their place depends on the rows above them.
  const linked = links(bytes, name).filter((l) => l.type === 'table' || l.type === 'drawing')
  for (const xml of Object.values(readText(bytes, linked.map((l) => l.name)))) {
    const table = /<(?:\w+:)?table\s[^>]*>/.exec(xml)
    if (table) cover(attribute(table[0], 'ref') ?? '')
    for (const m of xml.matchAll(/<(?:\w+:)?row>(\d+)</g)) info.row = Math.max(info.row, Number(m[1]) + 1)
    for (const m of xml.matchAll(/<(?:\w+:)?col>(\d+)</g)) info.column = Math.max(info.column, Number(m[1]) + 1)
  }
  return info
}

function planSheet(info, looks, trim) {
  const plain = { painted: '', open: false }
  const look = (style) => looks[style] ?? plain
  const base = look(0)
  const under = new Map()
  const columnLook = (column) => {
    let found = under.get(column)
    if (!found) {
      const c = info.columns.find((x) => column >= x.from && column <= x.to)
      under.set(column, (found = c ? look(c.style) : base))
    }
    return found
  }
  const everyColumn = [base, ...info.columns.map((c) => look(c.style))]
  const lastRow = info.row + KEEP_ROWS
  const lastColumn = info.column + KEEP_COLUMNS
  const same = (a, b) => a.painted === b.painted && a.open === b.open

  return function rewriteRow(tag, inner, close, stats) {
    const row = Number(attribute(tag, 'r'))
    const below = row > lastRow
    const ownStyle = /\scustomFormat\s*=\s*["'](?:1|true)/.test(tag) ? look(Number(attribute(tag, 's') ?? 0)) : null
    let kept = ''
    let removed = 0
    cells(inner, (cell) => {
      if (!cell.empty || !(below || cell.column > lastColumn)) return void (kept += cell.xml)
      const now = look(cell.style)
      const then = ownStyle ?? columnLook(cell.column)
      // Unlocked cells in a protected sheet are where people may type.
      const locking = now.open === then.open || !info.guarded
      if (same(now, then) || (trim && locking && !then.painted)) removed++
      else {
        kept += cell.xml
        if (now.painted && locking && !then.painted) stats.painted++
      }
    })
    stats.removed += removed
    if (below && !kept) {
      const special = /\s(?:hidden|outlineLevel|collapsed)\s*=\s*["'](?!0|false)/.test(tag)
      const tall = /\scustomHeight\s*=\s*["'](?:1|true)/.test(tag)
      const seen = ownStyle && !everyColumn.every((c) => same(c, ownStyle))
      if (!special && (trim ? !(ownStyle && info.guarded && ownStyle.open) : !tall && !seen)) {
        stats.rows++
        return ''
      }
      if (!special) stats.painted++
    }
    if (!removed) return tag + inner + close
    return kept ? tag + kept + close : tag.replace(/\s*\/?>$/, '/>')
  }
}

const GROUPS = [
  ['Pictures', /^xl\/media\//],
  ['Pivot table copies of the data', /^xl\/pivotCache\//],
  ['Formatting styles', /^xl\/styles\.xml$/],
  ['Texts', /^xl\/sharedStrings\.xml$/],
  ['Embedded files', /^xl\/embeddings\//],
  ['Copies of data from other files', /^xl\/externalLinks\//],
  ['Macros', /vbaProject/],
  ['Sheets', /^xl\/worksheets\/[^/]+\.xml$/]
]

function makeupOf(parts) {
  const sums = new Map()
  for (const p of parts) {
    const group = GROUPS.find(([, test]) => test.test(p.name))?.[0] ?? 'Other'
    sums.set(group, (sums.get(group) ?? 0) + p.packed)
  }
  return [...sums].map(([what, size]) => ({ what, bytes: size })).sort((a, b) => b.bytes - a.bytes)
}

/**
 * @param {Uint8Array} bytes an .xlsx or .xlsm file
 * @param {{trim?: boolean, check?: boolean}} options
 *   trim: also remove colours and borders far away from the data. check: only report.
 * @returns the report, with `output` when there is a smaller file
 */
export function slim(bytes, { trim = false, check = false } = {}) {
  const parts = open(bytes)
  const looks = readLooks(readText(bytes, ['xl/styles.xml'])['xl/styles.xml'] ?? '')
  const report = { before: bytes.length, after: bytes.length, makeup: makeupOf(parts), styles: looks.length, sheets: [], output: null }
  const rewrite = {}

  for (const { title, name } of sheetsOf(bytes, parts)) {
    const part = parts.find((p) => p.name === name)
    const sheet = { title, bytes: part.packed, cells: 0, lastRow: 0, removed: 0, rows: 0, painted: 0, skipped: null }
    report.sheets.push(sheet)
    try {
      const info = measure(bytes, name)
      sheet.cells = info.cells
      sheet.lastRow = info.row
      const plan = planSheet(info, looks, trim)
      const run = (write) => {
        const stats = { removed: 0, rows: 0, painted: 0 }
        walk((onText) => stream(bytes, name, onText), {
          // The stored size of the sheet is now wrong. Excel works it out again when it is missing.
          head: (text) => write(text.replace(/<(?:\w+:)?dimension\s[^>]*?(?:\/>|>\s*<\/(?:\w+:)?dimension>)/, '')),
          row: (tag, inner, close) => write(plan(tag, inner, close, stats)),
          tail: write
        })
        return stats
      }
      Object.assign(sheet, run(() => {}))
      if (sheet.removed || sheet.rows) rewrite[name] = run
    } catch (error) {
      if (!(error instanceof Unusual)) throw error
      sheet.skipped = error.message
    }
  }

  if (check || !Object.keys(rewrite).length) return report
  const output = rebuild(bytes, parts, rewrite)
  // Trust nothing: read the new file and compare what is in it.
  for (const name of Object.keys(rewrite)) {
    if (fingerprint(bytes, name).mark !== fingerprint(output, name).mark) throw new SheetslimError(`Something in ${name} would change, so nothing was saved. Please report this file.`)
  }
  if (output.length < bytes.length) {
    report.after = output.length
    report.output = output
  }
  return report
}
