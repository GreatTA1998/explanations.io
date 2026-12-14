// Pure summary logic (no browser/server imports), shared by the API routes and the Summary tab.
// Firestore shape, on the board doc (next to `transcript`): transcriptSummary = { v: 1, status, audioKey, startedAt?, createdAt?, summary?: string[], quotes?: [{ text, start }], model? }
//   status: 'generating' | 'done' | 'failed'. Keyed by audioKey, like the transcript it was made from.
import { wordsFromSegments } from './transcriptDocument.js'
import { audioKeyOf, readCachedTranscript } from './transcriptStatus.js'

export const SUMMARY_VERSION = 1
export const MIN_WORDS = 25 // below this there is nothing worth summarizing
export const MAX_QUOTES = 6
export const SUMMARY_STALE_MS = 150_000 // longer than the summarize route's maxDuration, so a live run is never restarted
const ANCHOR_CHARS = 24

export function buildSummaryRecord ({ status, audioKey, summary, quotes, model, now = new Date().toISOString() }) {
  if (status === 'generating') return { v: SUMMARY_VERSION, status, audioKey, startedAt: now }
  if (status === 'done') return { v: SUMMARY_VERSION, status, audioKey, summary, quotes, model, createdAt: now }
  return { v: SUMMARY_VERSION, status: 'failed', audioKey, createdAt: now }
}

const recordOf = (video) => {
  const s = video?.transcriptSummary
  return s && s.v === SUMMARY_VERSION && s.audioKey === audioKeyOf(video) ? s : null
}

export function summaryOf (video) {
  const s = recordOf(video)
  return s && s.status === 'done' && Array.isArray(s.summary) && s.summary.length ? s : null
}

// 'done' | 'busy' (someone is generating it right now) | 'go' (nothing usable: generate it).
export function summaryGate (video, now = Date.now()) {
  if (summaryOf(video)) return 'done'
  const s = recordOf(video), started = Date.parse(s?.startedAt || '')
  return s?.status === 'generating' && Number.isFinite(started) && now - started < SUMMARY_STALE_MS ? 'busy' : 'go'
}

export const enoughSpeech = (segments) => wordsFromSegments(segments).length >= MIN_WORDS

const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

// "[m:ss] text" per segment, so the model can cite a start time.
export const promptTranscript = (segments, maxChars = 90_000) =>
  segments.map((s) => `[${clock(s.start)}] ${s.text}`).join('\n').slice(0, maxChars)

const normalize = (text) => String(text || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')

// Check the model's output against the transcript: keep only quotes that really occur in it, and snap each
// one's start time to the transcript word it begins at (the occurrence nearest the model's own time guess).
export function validateSummary (raw, segments) {
  const summary = (Array.isArray(raw?.summary) ? raw.summary : []).map((p) => String(p ?? '').trim()).filter(Boolean).slice(0, 6)
  if (!summary.length) return null
  const words = wordsFromSegments(segments)
  let haystack = ''; const owner = []
  for (const word of words) {
    const n = normalize(word.text); haystack += n
    for (let i = 0; i < n.length; i += 1) owner.push(word.id)
  }
  const quotes = [], seen = new Set()
  for (const item of Array.isArray(raw?.quotes) ? raw.quotes : []) {
    const text = String(item?.text ?? '').trim(), needle = normalize(text)
    if (needle.length < 6) continue
    const id = findWord(haystack, owner, needle, words, Number(item?.start))
    if (id < 0 || seen.has(id)) continue
    seen.add(id); quotes.push({ text, start: Math.round(words[id].start * 10) / 10 })
  }
  quotes.sort((a, b) => a.start - b.start)
  return { summary, quotes: quotes.slice(0, MAX_QUOTES) }
}

function findWord (haystack, owner, needle, words, near) {
  for (const probe of needle.length > ANCHOR_CHARS ? [needle, needle.slice(0, ANCHOR_CHARS)] : [needle]) {
    let best = -1
    for (let at = haystack.indexOf(probe); at >= 0; at = haystack.indexOf(probe, at + 1)) {
      const id = owner[at]
      if (best < 0 || Math.abs(words[id].start - near) < Math.abs(words[best].start - near)) best = id
      if (!Number.isFinite(near)) break
    }
    if (best >= 0) return best
  }
  return -1
}
