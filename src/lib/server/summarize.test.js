import assert from 'node:assert/strict'
import test from 'node:test'
import { MIN_WORDS, enoughSpeech, summaryGate, summaryOf, validateSummary } from '../../helpers/transcriptSummary.js'
import { summarizeTranscript } from './summarize.js'

const words = (text, start, step = 0.5) => text.split(' ').map((word, i) => ({ word, start: start + i * step, end: start + (i + 1) * step - 0.05 }))
const seg = (text, start) => { const w = words(text, start); return { start, end: w.at(-1).end, text, words: w } }
const english = [seg('Today I want to explain how a heat pump moves heat instead of making it.', 0), seg('The refrigerant absorbs heat outside and releases it inside the house.', 20), seg('That is why it can deliver three units of heat for one unit of electricity.', 40)]
const quote = (text, start) => ({ text, start })

test('quotes are kept only if they occur in the transcript, and snap to the word they start at', () => {
  const out = validateSummary({
    summary: ['  A heat pump moves heat.  ', ''],
    quotes: [
      quote('the refrigerant absorbs heat OUTSIDE, and releases it inside', 3), // punctuation / case differ, time guess is off
      quote('That is why it can deliver three units of heat', 41),
      quote('This sentence was invented by the model', 10)
    ]
  }, english)
  assert.deepEqual(out.summary, ['A heat pump moves heat.'])
  assert.deepEqual(out.quotes.map((q) => q.start), [20, 40])
})

test('a quote that repeats snaps to the occurrence nearest the model time and ignores a bad time', () => {
  const repeated = [seg('Remember the key idea here. Some filler words to pad out this part of the talk a bit.', 0), seg('Remember the key idea here. And that is the end of it all, thank you.', 60)]
  assert.equal(validateSummary({ summary: ['x'], quotes: [quote('Remember the key idea here', 58)] }, repeated).quotes[0].start, 60)
  assert.equal(validateSummary({ summary: ['x'], quotes: [quote('Remember the key idea here', 'soon')] }, repeated).quotes[0].start, 0)
})

test('a quote that drifts after its opening still matches by its first words; unspaced Chinese matches too', () => {
  assert.equal(validateSummary({ summary: ['x'], quotes: [quote('The refrigerant absorbs heat outside and then, I think, releases it', 20)] }, english).quotes[0].start, 20)
  const zh = [{ start: 5, end: 25, text: '今天我們來談熱泵如何搬運熱量而不是製造熱量，這是一個很重要的觀念。' }]
  const out = validateSummary({ summary: ['摘要'], quotes: [quote('熱泵如何搬運熱量而不是製造熱量', 0)] }, zh)
  assert.equal(out.quotes.length, 1)
  assert.ok(out.quotes[0].start >= 5 && out.quotes[0].start < 25)
})

test('no summary text means no result; quotes are deduped and capped', () => {
  assert.equal(validateSummary({ summary: [], quotes: [] }, english), null)
  assert.equal(validateSummary(null, english), null)
  const dup = Array.from({ length: 9 }, () => quote('The refrigerant absorbs heat outside', 20))
  assert.equal(validateSummary({ summary: ['x'], quotes: dup }, english).quotes.length, 1)
})

test('gate and short-transcript check', () => {
  const video = (transcriptSummary) => ({ audioRefFullPath: 'audio/x', audioDownloadURL: 'https://a/x', transcriptSummary })
  const rec = { v: 1, audioKey: 'audio/x' }
  assert.equal(summaryGate(video(undefined)), 'go')
  assert.equal(summaryGate(video({ ...rec, status: 'failed' })), 'go')
  assert.equal(summaryGate(video({ ...rec, status: 'generating', startedAt: new Date().toISOString() })), 'busy')
  assert.equal(summaryGate(video({ ...rec, status: 'generating', startedAt: '2020-01-01T00:00:00Z' })), 'go')
  assert.equal(summaryGate(video({ ...rec, status: 'done', summary: ['x'], quotes: [] })), 'done')
  assert.equal(summaryOf(video({ ...rec, audioKey: 'other', status: 'done', summary: ['x'], quotes: [] })), null)
  assert.equal(enoughSpeech(english), true)
  assert.equal(enoughSpeech([seg('hi there', 0)]), false)
  assert.ok(MIN_WORDS > 5)
})

test('summarizeTranscript sends the timestamped transcript and validates the reply', async () => {
  let sent
  const fetchImpl = async (url, init) => {
    sent = JSON.parse(init.body)
    const content = JSON.stringify({ summary: ['Heat pumps move heat.'], quotes: [quote('The refrigerant absorbs heat outside', 20)] })
    return { ok: true, json: async () => ({ choices: [{ message: { content } }] }) }
  }
  const out = await summarizeTranscript({ segments: english, apiKey: 'k', fetchImpl })
  assert.equal(sent.model, 'gpt-4o-mini')
  assert.match(sent.messages[1].content, /^\[0:00\] Today I want/)
  assert.deepEqual(out.quotes, [{ text: 'The refrigerant absorbs heat outside', start: 20 }])
  await assert.rejects(summarizeTranscript({ segments: english, apiKey: 'k', fetchImpl: async () => ({ ok: false, status: 500 }) }))
})
