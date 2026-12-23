// Firestore REST helpers for the server routes. The key is the public Firebase web key (same one the client ships).
export const PROJECT = 'feynman-mvp'
export const API_KEY = 'AIzaSyB7XsbhYEd_4DQigc_hfnmdpcwlvzugPOw'

export const fsUrl = (path, extra = '') =>
  `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/${path.split('/').map(encodeURIComponent).join('/')}?${extra}key=${API_KEY}`

const authHeaders = (token) => (token ? { authorization: `Bearer ${token}` } : {})

export function fsVal (value) {
  if (value === null) return { nullValue: null }
  if (typeof value === 'boolean') return { booleanValue: value }
  if (typeof value === 'number') return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value }
  if (typeof value === 'string') return { stringValue: value }
  if (Array.isArray(value)) return { arrayValue: { values: value.map(fsVal) } }
  if (typeof value === 'object') {
    const fields = {}
    for (const [k, v] of Object.entries(value)) if (v !== undefined) fields[k] = fsVal(v)
    return { mapValue: { fields } }
  }
  return { nullValue: null }
}

export function fsDecode (v) {
  if (!v || 'nullValue' in v) return null
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, fsDecode(x)]))
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fsDecode)
  if ('integerValue' in v) return Number(v.integerValue)
  return v.doubleValue ?? v.stringValue ?? v.booleanValue ?? null
}

// The whole board doc as a plain object, or null.
export async function readBoardDoc (path, token) {
  try {
    const response = await fetch(fsUrl(path), { headers: authHeaders(token) })
    return response.ok ? fsDecode({ mapValue: { fields: (await response.json())?.fields || {} } }) : null
  } catch { return null }
}

// Writes just these top-level fields of the board doc.
export async function patchBoardFields (path, token, fields) {
  try {
    const mask = Object.keys(fields).map((k) => `updateMask.fieldPaths=${k}&`).join('')
    const body = JSON.stringify({ fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, fsVal(v)])) })
    const response = await fetch(fsUrl(path, mask), { method: 'PATCH', headers: { 'content-type': 'application/json', ...authHeaders(token) }, body })
    return response.ok
  } catch { return false }
}
