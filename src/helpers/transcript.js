import { browser } from '$app/environment'
import { writable } from 'svelte/store'
import { getAuth } from 'firebase/auth'
import { updateFirestoreDoc } from './crud.js'
import { audioKeyOf, buildTranscriptRecord, readCachedTranscript } from './transcriptStatus.js'

// The board doc's `transcript` field (written by /api/transcribe) is the source of truth.
// This store only covers this tab's gap before the server's first write, and failures that never reached the server.
// { [audioKey]: { status: 'transcribing' | 'failed', error? } }
export const localTranscripts = writable({})
const FAIL = 'Could not transcribe this recording.'
const TOO_SLOW = 'Transcription took too long, so it was stopped. Try again.'

function setLocal (key, entry) {
  localTranscripts.update((all) => {
    const next = { ...all }
    if (entry) next[key] = entry; else delete next[key]
    return next
  })
}

// Call right after a recording uploads. Resolves once the request is on its way (a keepalive fetch survives the page reload that follows).
export function startTranscriptForNewVideo (video) {
  if (!browser || !video?.audioDownloadURL || !video?.path || readCachedTranscript(video) != null) return Promise.resolve()
  return requestTranscript(video)
}

// Same endpoint, for the panel's Retry button.
export function retryTranscript (video) {
  if (!browser || !video?.audioDownloadURL || !video?.path) return Promise.resolve()
  return requestTranscript(video)
}

async function requestTranscript (video) {
  const key = audioKeyOf(video)
  setLocal(key, { status: 'transcribing' })
  let token = ''
  try { token = (await getAuth().currentUser?.getIdToken()) || '' } catch {}
  if (!token) return fail(video, key, 'Sign in again to transcribe this recording.', false)

  const request = fetch('/api/transcribe', {
    method: 'POST', keepalive: true,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ audioDownloadURL: video.audioDownloadURL, path: video.path, audioKey: key })
  })
  // Don't make callers wait for the (minutes-long) response: they reload the page next.
  request.then((response) => settle(video, key, response), () => fail(video, key, FAIL, true))
}

async function settle (video, key, response) {
  const body = await response.json().catch(() => ({}))
  if (response.ok && !body.error) return setLocal(key, null) // done or already running: the doc listener shows it
  if (body.saved) return setLocal(key, null) // the server recorded its own failure on the doc
  const message = (typeof body.error === 'string' && body.error) || (response.status === 504 ? TOO_SLOW : FAIL)
  return fail(video, key, message, ![401, 403, 429].includes(response.status))
}

// Failures the server could not record (timeout, offline, auth): keep a local message and try to write it to the doc.
async function fail (video, key, message, record) {
  setLocal(key, { status: 'failed', error: message })
  if (!record || !video?.path) return
  try { await updateFirestoreDoc(video.path, { transcript: buildTranscriptRecord({ status: 'failed', audioKey: key, error: message }) }) }
  catch (err) { console.error(message, err) }
}
