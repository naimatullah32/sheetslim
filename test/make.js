import { zipSync, strToU8 } from 'fflate'

const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'

// Styles: 0 plain, 1 other font, 2 yellow, 3 border, 4 unlocked, 5 fill "none"
export const STYLES = `<styleSheet ${NS}><fonts count="2"><font/><font><b/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFFF00"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/></border><border><left style="thin"/><right/></border></borders>
<cellXfs count="6"><xf/><xf fontId="1" applyFont="1"/><xf fillId="2"/><xf borderId="1"/><xf><protection locked="0"/></xf><xf fillId="0" borderId="0"/></cellXfs></styleSheet>`

export function book({ rows = '', head = '', tail = '', sheet, styles = STYLES, extra = {}, rels = '' } = {}) {
  const files = {
    '[Content_Types].xml': '<Types/>',
    'xl/workbook.xml': `<workbook ${NS} xmlns:r="${R}"><sheets><sheet name="A &amp; B" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships><Relationship Id="rId1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    'xl/worksheets/sheet1.xml': sheet ?? `<worksheet ${NS}><dimension ref="A1:Z999999"/>${head}<sheetData>${rows}</sheetData>${tail}</worksheet>`,
    'xl/styles.xml': styles,
    ...(rels && { 'xl/worksheets/_rels/sheet1.xml.rels': `<Relationships>${rels}</Relationships>` }),
    ...extra
  }
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, typeof v === 'string' ? strToU8(v) : v])), { level: 0 })
}

export const rel = (type, target) => `<Relationship Id="x" Type="${R}/${type}" Target="${target}"/>`
export const range = (from, to, make) => Array.from({ length: to - from + 1 }, (_, i) => make(from + i)).join('')
export const ghost = (from, to, style, attributes = '') => range(from, to, (r) => `<row r="${r}"${attributes}><c r="A${r}" s="${style}"/></row>`)
