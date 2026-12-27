// Two styles "look" the same on an empty cell when fill, border and locking are the same.
// Font, alignment and number format can't be seen until something is typed.

import { attribute } from './sheet.js'

const section = (xml, name) => new RegExp(`<((?:\\w+:)?)${name}(?=[\\s>])[^>]*>([\\s\\S]*?)</\\1${name}>`).exec(xml)?.[2] ?? ''
const items = (xml, name) => xml.match(new RegExp(`<((?:\\w+:)?)${name}(?=[\\s/>])(?:[^>]*/>|[^>]*>[\\s\\S]*?</\\1${name}>)`, 'g')) ?? []

export function readLooks(styles) {
  const fills = items(section(styles, 'fills'), 'fill').map((f) => (/patternType\s*=\s*["'](?!none)/.test(f) || /gradientFill/.test(f) ? f : ''))
  const borders = items(section(styles, 'borders'), 'border').map((b) => (/\sstyle\s*=\s*["'](?!none)/.test(b) ? b : ''))
  const looks = items(section(styles, 'cellXfs'), 'xf').map((xf) => {
    const fill = fills[Number(attribute(xf, 'fillId') ?? 0)] ?? ''
    const border = borders[Number(attribute(xf, 'borderId') ?? 0)] ?? ''
    const open = /<(?:\w+:)?protection[^>]*\slocked\s*=\s*["'](?:0|false)["']/.test(xf)
    return { painted: fill || border ? `${fill}|${border}` : '', open }
  })
  if (!looks.length) looks.push({ painted: '', open: false })
  return looks
}
