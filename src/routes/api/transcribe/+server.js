import { env } from '$env/dynamic/private'
import {
  MESSAGES, MODEL_ID, SafeTranscriptError, isBoardPath, transcribeStoredAudio
} from '$lib/server/transcribeAudio.js'
import { FUNCTION_MAX_SECONDS, buildTranscriptRecord, transcriptGate } from '../../../helpers/transcriptStatus.js'
import { buildSummaryRecord, enoughSpeech } from '../../../helpers/transcriptSummary.js'
import { fsUrl, patchBoardFields } from '$lib/server/boardDoc.js'
import { generateAndStoreSummary } from '$lib/server/summarize.js'

// Needs @sveltejs/adapter-vercel >= 2 (1.x ignores route config). Keep in sync with FUNCTION_MAX_SECONDS.
export const config = { maxDuration: 300, split: true }

// Give up a little before Vercel would kill us, so the doc says "failed" instead of staying "transcribing".
const DEADLINE_MS = (FUNCTION_MAX_SECONDS - 20) * 1000
// Retrying cannot fix these.
const PERMANENT = new Set([MESSAGES.tooLong, MESSAGES.tooLarge, MESSAGES.unknown, MESSAGES.unsplittable, MESSAGES.empty])

const API_KEY = 'AIzaSyB7XsbhYEd_4DQigc_hfnmdpcwlvzugPOw'
const RATE_WINDOW_MS = 60_000, RATE_MAX = 6
const rateHits = new Map()
// The summary is chained after the transcript in this same invocation, only if it can finish before the function limit.
const SUMMARY_MIN_MS = 20_000, SUMMARY_MAX_MS = 45_000, SUMMARY_MARGIN_MS = 10_000

export async function POST ({ request }) {
  const startedAt = Date.now()
  const apiKey = String(env?.OPENAI_API_KEY ?? process.env.OPENAI_API_KEY ?? '').trim()
  if (!apiKey) {
    console.error('transcription skipped: OPENAI_API_KEY is not set')
    return json(200, { skipped: true, error: MESSAGES.unconfigured })
  }

  const token = bearer(request)
  const uid = token ? await firebaseUid(token) : ''
  if (!token || !uid) return json(401, { error: MESSAGES.failed })
  if (!rateOk(uid)) return json(429, { error: MESSAGES.failed })

  let payload
  try {
    const declared = Number(request.headers.get('content-length') || 0)
    if (Number.isFinite(declared) && declared > 100_000) return json(413, { error: MESSAGES.failed })
    payload = await request.json()
  } catch { return json(400, { error: MESSAGES.unreadable }) }

  const audioDownloadURL = payload?.audioDownloadURL, path = payload?.path
  const audioKey = usableKey(payload?.audioKey, audioDownloadURL)
  if (!audioKey || typeof audioDownloadURL !== 'string' || !isBoardPath(path)) return json(400, { error: MESSAGES.unreadable })

  const board = await readBoard(path, token)
  if (!board || board.creatorUID !== uid || board.audioDownloadURL !== audioDownloadURL) return json(403, { error: MESSAGES.failed })

  const gate = transcriptGate(board.transcript, audioKey)
  if (gate === 'done') return json(200, { done: true, saved: true })
  if (gate === 'busy') return json(200, { busy: true, saved: true })

  await persist(path, token, buildTranscriptRecord({ status: 'transcribing', audioKey }))
  try {
    const result = await withDeadline(transcribeStoredAudio({ url: audioDownloadURL, apiKey }), DEADLINE_MS)
    const summaryMs = Math.min(SUMMARY_MAX_MS, startedAt + FUNCTION_MAX_SECONDS * 1000 - SUMMARY_MARGIN_MS - Date.now())
    const summarize = !result.error && summaryMs >= SUMMARY_MIN_MS && enoughSpeech(result.segments)
    // The "generating" marker is written together with the transcript, so the Summary tab never races this step.
    const saved = await persist(path, token, recordOf(audioKey, result), summarize ? { transcriptSummary: buildSummaryRecord({ status: 'generating', audioKey }) } : {})
    if (saved && summarize) await generateAndStoreSummary({ path, token, audioKey, segments: result.segments, apiKey, timeoutMs: summaryMs })
    return json(200, result.error ? { error: result.error, saved } : { segments: result.segments, saved })
  } catch (err) {
    const message = err instanceof SafeTranscriptError ? err.message : MESSAGES.failed
    if (!(err instanceof SafeTranscriptError)) console.error('transcription failed')
    return json(200, { error: message, saved: await persist(path, token, recordOf(audioKey, { error: message })) })
  }
}

function recordOf (audioKey, result) {
  if (result.error) return buildTranscriptRecord({ status: 'failed', audioKey, error: result.error, retryable: !PERMANENT.has(result.error) })
  return buildTranscriptRecord({ status: 'done', audioKey, segments: result.segments, extra: { engine: 'openai', model: MODEL_ID } })
}

function withDeadline (promise, ms) {
  let timer
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new SafeTranscriptError(MESSAGES.timedOut)), ms) })
  return Promise.race([promise, late]).finally(() => clearTimeout(timer))
}

function rateOk (uid) {
  const now = Date.now(), prior = (rateHits.get(uid) || []).filter((t) => now - t < RATE_WINDOW_MS)
  if (prior.length >= RATE_MAX) { rateHits.set(uid, prior); return false }
  prior.push(now); rateHits.set(uid, prior); return true
}

async function readBoard (path, token) {
  try {
    const response = await fetch(fsUrl(path), { headers: { authorization: `Bearer ${token}` } })
    if (!response.ok) return null
    const f = (await response.json())?.fields || {}
    const t = f.transcript?.mapValue?.fields || {}
    const transcript = f.transcript?.mapValue ? {
      v: Number(t.v?.integerValue), status: t.status?.stringValue, complete: t.complete?.booleanValue === true,
      audioKey: t.audioKey?.stringValue, startedAt: t.startedAt?.stringValue, createdAt: t.createdAt?.stringValue
    } : null
    return { creatorUID: f.creatorUID?.stringValue || '', audioDownloadURL: f.audioDownloadURL?.stringValue || '', transcript }
  } catch { return null }
}

function usableKey (audioKey, audioDownloadURL) {
  if (typeof audioKey === 'string' && audioKey.trim() && audioKey.length <= 2000 && !/[\r\n]/.test(audioKey)) return audioKey
  return typeof audioDownloadURL === 'string' && audioDownloadURL.length <= 2000 ? audioDownloadURL : ''
}

function bearer (request) {
  const m = (request.headers.get('authorization') || '').match(/^Bearer ([A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+)$/)
  return m ? m[1] : ''
}

async function firebaseUid (token) {
  try {
    const response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${API_KEY}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: token })
    })
    if (!response.ok) return ''
    const uid = (await response.json())?.users?.[0]?.localId
    return typeof uid === 'string' && uid.length <= 128 ? uid : ''
  } catch { return '' }
}

async function persist (path, token, record, extra = {}) {
  if (!token || !isBoardPath(path)) return false
  return patchBoardFields(path, token, { transcript: record, ...extra })
}

function json (status, body) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}
