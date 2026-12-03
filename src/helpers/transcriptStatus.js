// Pure transcript-status logic (no browser/server imports) shared by the API route, the client helper and the panel.
// Firestore shape, on the board doc: transcript = { v: 2, status, complete, audioKey, startedAt?, createdAt?, error?, retryable?, segments? }
//   status: 'transcribing' | 'done' | 'failed'. Docs written before `status` existed are read by `complete` / `error`.

export const TRANSCRIPT_VERSION = 2
export const FUNCTION_MAX_SECONDS = 300 // keep in sync with `maxDuration` in src/routes/api/transcribe/+server.js
export const STALE_AFTER_MS = (FUNCTION_MAX_SECONDS + 60) * 1000 // a run older than the function limit cannot still be alive

export const audioKeyOf = (video) => video?.audioRefFullPath || video?.audioDownloadURL || ''

export function buildTranscriptRecord ({ status, audioKey, now = new Date().toISOString(), segments, error, retryable, extra }) {
  if (status === 'transcribing') return { v: TRANSCRIPT_VERSION, status, complete: false, audioKey, startedAt: now }
  if (status === 'done') return { v: TRANSCRIPT_VERSION, status, complete: true, audioKey, segments, createdAt: now, ...extra }
  return { v: TRANSCRIPT_VERSION, status: 'failed', complete: false, audioKey, error, retryable: retryable !== false, createdAt: now }
}

const currentRecord = (video) => {
  const s = video?.transcript
  return s && s.v === TRANSCRIPT_VERSION && (!s.audioKey || s.audioKey === audioKeyOf(video)) ? s : null
}

export function readCachedTranscript (video) {
  const s = currentRecord(video)
  return s && s.complete === true && Array.isArray(s.segments) ? s.segments : null
}

export function isStale (record, now = Date.now()) {
  const started = Date.parse(record?.startedAt || record?.createdAt || '')
  return !Number.isFinite(started) || now - started > STALE_AFTER_MS
}

// What the panel shows. `local` is this tab's own in-flight/failed entry for the audio (see helpers/transcript.js).
// Returns { kind: 'ready'|'transcribing'|'failed'|'none', segments, message, retry: null | 'Retry' | 'Transcribe' }
export function transcriptDisplay (video, { local = null, isOwner = false, now = Date.now() } = {}) {
  const segments = readCachedTranscript(video)
  if (segments) return { kind: 'ready', segments, message: '', retry: null }
  const hasAudio = Boolean(audioKeyOf(video)) && Boolean(video?.audioDownloadURL)
  const canRetry = isOwner && hasAudio
  const record = currentRecord(video)

  if (local?.status === 'transcribing') return { kind: 'transcribing', segments: [], message: 'Transcribing…', retry: null }
  if (local?.status === 'failed') return failed(local.error, true, canRetry)
  if (record?.status === 'transcribing' || (record && !record.status && !record.complete && !record.error && record.startedAt)) {
    return isStale(record, now)
      ? failed('Transcription seems to have stopped before it finished.', true, canRetry)
      : { kind: 'transcribing', segments: [], message: 'Transcribing…', retry: null }
  }
  if (record && !record.complete && (record.status === 'failed' || record.error)) return failed(record.error, record.retryable !== false, canRetry)
  return { kind: 'none', segments: [], message: 'No transcript yet.', retry: canRetry ? 'Transcribe' : null }
}

function failed (error, retryable, canRetry) {
  return { kind: 'failed', segments: [], message: error || 'Could not transcribe this recording.', retry: retryable && canRetry ? 'Retry' : null }
}

// Server gate before starting work: never redo a finished transcript, never double-run a live one.
export function transcriptGate (record, audioKey, now = Date.now()) {
  if (!record || (record.audioKey && record.audioKey !== audioKey)) return 'go'
  if (record.complete === true) return 'done'
  if (record.status === 'transcribing' && !isStale(record, now)) return 'busy'
  return 'go'
}
