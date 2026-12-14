import { env } from '$env/dynamic/private'
import { isBoardPath } from '$lib/server/transcribeAudio.js'
import { readBoardDoc, patchBoardFields } from '$lib/server/boardDoc.js'
import { generateAndStoreSummary } from '$lib/server/summarize.js'
import { buildSummaryRecord, enoughSpeech, summaryGate } from '../../../helpers/transcriptSummary.js'
import { audioKeyOf, readCachedTranscript } from '../../../helpers/transcriptStatus.js'

// Lazy path for videos that have a transcript but no summary (the transcribe route chains it for new ones).
export const config = { maxDuration: 60, split: true }

const RATE_WINDOW_MS = 60_000, RATE_MAX = 10
const rateHits = new Map()

export async function POST ({ request, getClientAddress }) {
  const apiKey = String(env?.OPENAI_API_KEY ?? process.env.OPENAI_API_KEY ?? '').trim()
  if (!apiKey) return json(503, { error: 'Summaries are not configured on this server.' })

  let path = ''
  try { path = (await request.json())?.path } catch {}
  if (!isBoardPath(path)) return json(400, { error: 'Could not read this video.' })

  // The transcript comes from the doc, never from the request, so this cannot be used as a free text model.
  const token = bearer(request)
  const video = await readBoardDoc(path, token)
  const segments = video && readCachedTranscript(video)
  if (!segments || !enoughSpeech(segments)) return json(200, { error: 'There is no transcript to summarize yet.' })
  const gate = summaryGate(video)
  if (gate !== 'go') return json(200, { busy: gate === 'busy' })
  if (!rateOk(clientId(request, getClientAddress))) return json(429, { error: 'Too many requests. Try again in a minute.' })

  const audioKey = audioKeyOf(video)
  await patchBoardFields(path, token, { transcriptSummary: buildSummaryRecord({ status: 'generating', audioKey }) })
  const record = await generateAndStoreSummary({ path, token, audioKey, segments, apiKey, timeoutMs: 45_000 })
  return json(200, record.status === 'done' ? { summary: record } : { error: 'Could not summarize this video.' })
}

function rateOk (id) {
  const now = Date.now(), prior = (rateHits.get(id) || []).filter((t) => now - t < RATE_WINDOW_MS)
  if (prior.length >= RATE_MAX) { rateHits.set(id, prior); return false }
  prior.push(now); rateHits.set(id, prior); return true
}

function clientId (request, getClientAddress) {
  try { return getClientAddress() } catch { return request.headers.get('x-forwarded-for') || 'unknown' }
}

// Optional Firebase ID token; the board doc is readable and writable without one.
function bearer (request) {
  const m = (request.headers.get('authorization') || '').match(/^Bearer ([A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+)$/)
  return m ? m[1] : ''
}

function json (status, body) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}
