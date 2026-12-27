import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { strFromU8, unzipSync } from 'fflate'
import { KEEP_ROWS, SheetslimError, slim } from '../src/index.js'
import { book, ghost, rel } from './make.js'

const DATA = '<row r="1"><c r="A1" t="inlineStr"><is><t>Name</t></is></c><c r="B1" s="1"><v>5</v></c></row><row r="2"><c r="A2"><f>B1*2</f><v>10</v></c></row>'
const END = 2 + KEEP_ROWS
const FAR = 3000
const sheet = (bytes) => strFromU8(unzipSync(bytes)['xl/worksheets/sheet1.xml'])
const only = (options, flags) => slim(book(options), flags).sheets[0]

test('removes invisible cells far below the data and keeps everything else', () => {
  const input = book({ rows: DATA + ghost(3, FAR, 1) })
  const r = slim(input)
  assert.equal(r.sheets[0].title, 'A & B')
  assert.equal(r.sheets[0].removed, FAR - END)
  const out = sheet(r.output)
  assert.ok(out.includes(DATA))
  assert.ok(out.includes(`r="${END}"`) && !out.includes(`r="${END + 1}"`))
  const [a, b] = [unzipSync(input), unzipSync(r.output)]
  assert.deepEqual(Object.keys(a), Object.keys(b))
  for (const name in a) if (!name.includes('sheet1')) assert.deepEqual(a[name], b[name])
})
test('colours and borders stay, unless trim is on', () => {
  for (const style of [2, 3]) {
    assert.deepEqual([only({ rows: DATA + ghost(3, FAR, style) }).removed, only({ rows: DATA + ghost(3, FAR, style) }).painted], [0, FAR - END])
    assert.equal(only({ rows: DATA + ghost(3, FAR, style) }, { trim: true }).removed, FAR - END)
  }
})
test('a white cell in a yellow column stays, or it would turn yellow', () => {
  const head = '<cols><col min="1" max="1" style="2"/></cols>'
  for (const trim of [false, true]) assert.equal(only({ head, rows: DATA + ghost(3, FAR, 1) }, { trim }).removed, 0)
  assert.equal(only({ head, rows: DATA + ghost(3, FAR, 2) }).removed, FAR - END)
})
test('the colour of a row counts too', () => {
  assert.equal(only({ rows: DATA + ghost(3, FAR, 1, ' s="2" customFormat="1"') }).removed, 0)
  const r = only({ rows: DATA + ghost(3, FAR, 2, ' s="2" customFormat="1"') })
  assert.deepEqual([r.removed, r.rows], [FAR - END, 0])
})
test('hidden rows stay always, tall rows only without trim', () => {
  assert.equal(only({ rows: DATA + ghost(3, FAR, 1, ' hidden="1"') }, { trim: true }).rows, 0)
  assert.equal(only({ rows: DATA + ghost(3, FAR, 1, ' ht="40" customHeight="1"') }).rows, 0)
  assert.equal(only({ rows: DATA + ghost(3, FAR, 1, ' ht="40" customHeight="1"') }, { trim: true }).rows, FAR - END)
})
test('unlocked cells of a protected sheet stay', () => {
  const tail = '<sheetProtection sheet="1"/>'
  for (const trim of [false, true]) assert.equal(only({ tail, rows: DATA + ghost(3, FAR, 4) }, { trim }).removed, 0)
  assert.equal(only({ rows: DATA + ghost(3, FAR, 4) }, { trim: true }).removed, FAR - END)
})
test('merged cells, tables and pictures count as content', () => {
  const rows = DATA + ghost(3, FAR, 1)
  assert.equal(only({ rows, tail: '<mergeCells><mergeCell ref="A2900:C2950"/></mergeCells>' }).removed, 0)
  assert.equal(only({ rows, rels: rel('table', '../tables/t.xml'), extra: { 'xl/tables/t.xml': '<table ref="A1:B2900"/>' } }).removed, 0)
  assert.equal(only({ rows, rels: rel('drawing', '/xl/drawings/d.xml'), extra: { 'xl/drawings/d.xml': '<xdr:from><xdr:col>1</xdr:col><xdr:row>2900</xdr:row></xdr:from>' } }).removed, 0)
})
test('empty cells far to the right go as well', () => {
  const r = only({ rows: '<row r="1"><c r="A1"><v>1</v></c><c r="B1" s="1"/><c r="ZZ1" s="1"/><c r="AAA1" s="2"/></row>' })
  assert.deepEqual([r.removed, r.painted], [1, 1])
})
test('keeps cells with anything unusual on them', () => {
  assert.equal(only({ rows: `${DATA}<row r="9000"><c r="A9000" vm="1"/></row>` }).lastRow, 9000)
})
test('leaves sheets alone that it does not fully understand', () => {
  for (const rows of ['<row><c><v>1</v></c></row>', '<row r="5"/><row r="2"/>', '<row r="1"><c r="A1"/><!-- hi --></row>', '<!-- hi --><row r="1"/>']) {
    const r = slim(book({ rows }))
    assert.ok(r.sheets[0].skipped, rows)
    assert.equal(r.output, null)
  }
})
test('works when every tag has a prefix, and with pieces cut anywhere', () => {
  const rows = (DATA + ghost(3, 20000, 1)).replace(/<(\/?)(?=\w)/g, '<$1x:')
  const r = slim(book({ sheet: `<x:worksheet xmlns:x="u"><x:sheetData>${rows}</x:sheetData></x:worksheet>` }))
  assert.equal(r.sheets[0].removed, 20000 - END)
  assert.ok(sheet(r.output).endsWith('</x:sheetData></x:worksheet>'))
})
test('does nothing when there is nothing to do', () => {
  const r = slim(book({ rows: DATA }))
  assert.deepEqual([r.output, r.after], [null, r.before])
})
test('explains files it cannot use', () => {
  const says = (bytes, message) => assert.throws(() => slim(bytes), (e) => e instanceof SheetslimError && message.test(e.message))
  says(Uint8Array.of(0xd0, 0xcf, 0x11), /old \.xls file, or an Excel file with a password/)
  says(Uint8Array.of(1, 2, 3), /not an Excel file/)
  says(Uint8Array.of(0x50, 0x4b, 3, 4), /damaged/)
  says(book({ extra: { '_xmlsignatures/sig1.xml': '<x/>' } }), /signed/)
})
test('command line', () => {
  const folder = mkdtempSync(join(tmpdir(), 'sheetslim-'))
  const file = join(folder, 'a.xlsx')
  const bytes = book({ rows: DATA + ghost(3, 9000, 1) })
  writeFileSync(file, bytes)
  const run = (...args) => spawnSync(process.execPath, [fileURLToPath(new URL('../src/cli.js', import.meta.url)), ...args], { encoding: 'utf8' })
  assert.equal(run(file, '--check').status, 1)
  assert.ok(!existsSync(join(folder, 'a.slim.xlsx')))
  const done = run(file)
  assert.equal(done.status, 0)
  assert.match(done.stdout, /% smaller/)
  assert.deepEqual(new Uint8Array(readFileSync(file)), bytes)
  assert.equal(run(join(folder, 'a.slim.xlsx'), '--check').status, 0)
  assert.equal(JSON.parse(run(file, '--json').stdout).sheets[0].lastRow, 2)
  assert.equal(run(file, '-o', file).status, 2)
  assert.equal(run('nothing.xlsx').status, 2)
})
