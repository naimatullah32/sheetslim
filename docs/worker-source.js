import { describe } from '../src/describe.js'
import { SheetslimError, slim } from '../src/index.js'

onmessage = ({ data: { bytes, trim } }) => {
  try {
    const { output, ...report } = slim(bytes, { trim })
    postMessage({ report, text: describe(report, { trim }), output }, output ? [output.buffer] : [])
  } catch (error) {
    postMessage({ error: error instanceof SheetslimError ? error.message : `Something went wrong: ${error.message}` })
  }
}
