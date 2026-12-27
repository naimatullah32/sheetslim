#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { parse, resolve, format } from 'node:path'
import { parseArgs } from 'node:util'
import { SheetslimError, slim } from './index.js'
import { describe } from './describe.js'

const HELP = `sheetslim: why is my Excel file so big?

  sheetslim report.xlsx              saves a smaller report.slim.xlsx
  sheetslim report.xlsx --check      only explains, saves nothing

Options
  --trim          Also remove colours and borders far away from your data
  --output FILE   Another name for the result
  --json          Print the result as JSON
  --version, --help

Your original file is never changed.
Exit code: 0 done, or nothing to do. 1 with --check: it can be smaller. 2 error.`

try {
  const { values: v, positionals } = parseArgs({
    allowPositionals: true,
    options: { check: { type: 'boolean' }, trim: { type: 'boolean' }, output: { type: 'string', short: 'o' }, json: { type: 'boolean' }, version: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } }
  })
  if (v.version) console.log(JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).version)
  else if (v.help || positionals.length !== 1) console.log(HELP)
  else {
    const file = positionals[0]
    if (!existsSync(file)) throw new SheetslimError(`File not found: ${file}`)
    const { dir, name, ext } = parse(file)
    const target = v.output ?? format({ dir, name: `${name}.slim`, ext })
    if (resolve(target) === resolve(file)) throw new SheetslimError('Choose another name for the result, so that your original stays safe.')
    const { output, ...report } = slim(new Uint8Array(readFileSync(file)), v)
    if (output) writeFileSync(target, output)
    if (v.json) console.log(JSON.stringify({ ...report, saved: output ? target : null }, null, 2))
    else {
      const text = describe(report, v)
      console.log(`\n${text.lines.join('\n')}`)
      if (output) console.log(`\nSaved as ${target}`)
      if (text.tips.length) console.log(`\n${text.tips.map((t) => `- ${t}`).join('\n')}`)
    }
    if (v.check && report.sheets.some((s) => s.removed || s.rows)) process.exitCode = 1
  }
} catch (error) {
  if (!(error instanceof SheetslimError) && !error.code?.startsWith?.('ERR_PARSE_ARGS')) throw error
  console.error(`sheetslim: ${error.message}`)
  process.exitCode = 2
}
