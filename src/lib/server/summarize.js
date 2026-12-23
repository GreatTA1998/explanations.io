import { buildSummaryRecord, promptTranscript, validateSummary } from '../../helpers/transcriptSummary.js'
import { patchBoardFields } from './boardDoc.js'

export const SUMMARY_MODEL = 'gpt-4o-mini'
const INSTRUCTIONS = [
  'You summarize a spoken explanation video from its timestamped transcript ("[m:ss] text" per line).',
  'Write in the transcript\'s language; if it is Chinese, write Traditional Chinese (繁體中文).',
  'summary: 2-4 short, well-written paragraphs (or tight bullet sentences) that capture the main ideas in order. Be concrete and concise; no filler such as "the speaker says".',
  `quotes: the 3-6 most important moments, each copied VERBATIM from the transcript (one or two sentences, under 220 characters, no editing), with start = the second at which that quote begins.`
].join('\n')
const SCHEMA = {
  name: 'video_summary', strict: true,
  schema: {
    type: 'object', additionalProperties: false, required: ['summary', 'quotes'],
    properties: {
      summary: { type: 'array', items: { type: 'string' } },
      quotes: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['text', 'start'], properties: { text: { type: 'string' }, start: { type: 'number' } } } }
    }
  }
}

// -> { summary: string[], quotes: [{ text, start }] }; throws when the model's answer has no usable summary.
export async function summarizeTranscript ({ segments, apiKey, timeoutMs = 45_000, fetchImpl = fetch }) {
  const response = await fetchImpl('https://api.openai.com/v1/chat/completions', {
    method: 'POST', signal: AbortSignal.timeout(timeoutMs),
    headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: SUMMARY_MODEL, temperature: 0.3, response_format: { type: 'json_schema', json_schema: SCHEMA },
      messages: [{ role: 'system', content: INSTRUCTIONS }, { role: 'user', content: promptTranscript(segments) }]
    })
  })
  if (!response.ok) throw new Error(`OpenAI summary failed ${response.status}`)
  const out = validateSummary(JSON.parse((await response.json())?.choices?.[0]?.message?.content || '{}'), segments)
  if (!out) throw new Error('OpenAI summary was empty')
  return out
}

// Generates and stores the summary on the board doc. Never throws; the stored record says how it went.
export async function generateAndStoreSummary ({ path, token, audioKey, segments, apiKey, timeoutMs }) {
  let record
  try { record = buildSummaryRecord({ status: 'done', audioKey, model: SUMMARY_MODEL, ...(await summarizeTranscript({ segments, apiKey, timeoutMs })) }) }
  catch (err) { console.error('summary failed', err?.message); record = buildSummaryRecord({ status: 'failed', audioKey }) }
  await patchBoardFields(path, token, { transcriptSummary: record })
  return record
}
