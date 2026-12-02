import {gunzipSync} from 'node:zlib'
import compressedIndex from '../generated/trophy-payload.mjs'
import {handler} from '../lib/trophy-access.mjs'

// Static import ensures the compressed index is bundled with this function,
// independently of the deployed runtime's current working directory.
let loaded
async function load() {
  if (!loaded) loaded = JSON.parse(gunzipSync(Buffer.from(compressedIndex,'base64')).toString('utf8'))
  return loaded
}
export default handler({load})
