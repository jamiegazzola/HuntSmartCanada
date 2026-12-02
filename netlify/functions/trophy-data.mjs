import {getApps, initializeApp} from 'firebase-admin/app'
import {getAuth} from 'firebase-admin/auth'
import {readFile} from 'node:fs/promises'
import {gunzipSync} from 'node:zlib'
import {handler, subscriber} from '../lib/trophy-access.mjs'

const app = getApps().find(app => app.name === 'trophy') ||
  initializeApp({projectId:'huntsmart-canada'}, 'trophy')
let loaded
async function load() {
  if (!loaded) {
    const bytes = await readFile('netlify/generated/trophy.json.gz')
    loaded = JSON.parse(gunzipSync(bytes))
  }
  return loaded
}

export default handler({
  verify: async token => (await getAuth(app).verifyIdToken(token)).uid,
  entitled: subscriber,
  // Free research rollout; valid Firebase sign-in still required.
  requirePremium: false,
  load
})
