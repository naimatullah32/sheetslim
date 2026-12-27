// Turns a report into sentences. Used by the command and by the web page.

export const size = (n) => (n < 1000 ? `${n} bytes` : n < 1e6 ? `${(n / 1000).toFixed(0)} KB` : `${(n / 1e6).toFixed(1)} MB`)
const number = (n) => n.toLocaleString('en-US')

export function describe(report, { trim = false } = {}) {
  const lines = []
  const tips = []
  const removed = report.sheets.reduce((n, s) => n + s.removed + s.rows, 0)
  if (report.after < report.before) lines.push(`${size(report.before)} is now ${size(report.after)}, ${Math.round((1 - report.after / report.before) * 100)}% smaller`)
  else lines.push(`${size(report.before)}`)
  lines.push('', 'What takes the space')
  for (const { what, bytes } of report.makeup.slice(0, 4)) if (bytes / report.before > 0.02) lines.push(`  ${size(bytes).padStart(9)}  ${what}`)

  const found = report.sheets.filter((s) => s.removed || s.rows || s.painted)
  if (found.length) lines.push('', 'Empty cells that take space')
  for (const s of found) {
    lines.push(`  ${s.title}: your data ends at row ${number(s.lastRow)}`)
    if (s.removed || s.rows) lines.push(`    ${number(s.removed)} empty cells and ${number(s.rows)} empty rows far away from it can go`)
    if (s.painted) lines.push(`    ${number(s.painted)} more have a colour, a border or a height`)
  }
  if (!removed && !found.length) lines.push('', 'No empty formatted cells far away from your data.')

  if (!trim && report.sheets.some((s) => s.painted > 1000)) tips.push('Use --trim to also remove the ones with a colour, border or height.')
  const share = (what) => (report.makeup.find((m) => m.what === what)?.bytes ?? 0) / report.before
  if (share('Pictures') > 0.3) tips.push('Pictures: in Excel, select one, then Picture Format > Compress Pictures.')
  if (share('Pivot table copies of the data') > 0.3) tips.push('Pivot tables keep a copy of their data. In PivotTable Options > Data, turn off "Save source data with file".')
  if (share('Copies of data from other files') > 0.3) tips.push('Links to other files keep copies. See Data > Edit Links.')
  if (report.styles > 10000) tips.push(`This file has ${number(report.styles)} cell formats. Excel stops at 65,490. In Excel for Windows, try Inquire > Clean Excess Cell Formatting.`)
  for (const s of report.sheets) if (s.skipped) tips.push(`${s.title} was left alone: ${s.skipped}.`)
  return { lines, tips }
}
