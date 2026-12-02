import {readFile} from 'node:fs/promises'
import {gunzipSync} from 'node:zlib'
import {handler} from '../lib/trophy-access.mjs'

// Public summaries only; the underlying anonymous inspection records remain server-side.
let loaded
async function load() {
  if (!loaded) {
    const bytes = await readFile('netlify/generated/trophy.json.gz')
    loaded = JSON.parse(gunzipSync(bytes))
  }
  return loaded
}
export default handler({load})
