import assert from 'node:assert/strict'
import test from 'node:test'
import {
  MAX_DURATION_SECONDS, MAX_REASONABLE_BYTES, MESSAGES,
  decideTranscription, isAllowedAudioUrl, isBoardPath,
  segmentsFromTranscription, transcriptionFile, transcribeStoredAudio
} from './transcribeAudio.js'

const AUDIO_URL = 'https://firebasestorage.googleapis.com/v0/b/feynman-mvp.appspot.com/o/audio%2Fabc123?alt=media&token=t'
const WEBM = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0])

test('30min/size guards, timeline shift, URL/path allow, timestamp fallback', async () => {
  assert.equal(decideTranscription(MAX_DURATION_SECONDS, 1).transcribe, true)
  assert.equal(decideTranscription(MAX_DURATION_SECONDS + 1, null).code, 'tooLong')
  assert.equal(decideTranscription(null, MAX_REASONABLE_BYTES + 1).code, 'tooLarge')
  assert.ok(MESSAGES.empty.includes('speech'))
  const plain = segmentsFromTranscription({ text: '  hello   room  ' }, 12.5, 3.25)
  assert.deepEqual(plain, [{ start: 12.5, end: 15.75, text: 'hello room' }])
  assert.equal('words' in plain[0], false)
  const shifted = segmentsFromTranscription({
    text: 'hello room', segments: [{ start: 0.1, end: 1.2, text: 'hello room' }],
    words: [{ word: 'hello', start: 0.1, end: 0.4 }, { word: 'room', start: 0.5, end: 1.1 }]
  }, 10, 2)
  assert.deepEqual(shifted[0].words, [
    { word: 'hello', start: 10.1, end: 10.4 }, { word: 'room', start: 10.5, end: 11.1 }
  ])
  assert.equal(isAllowedAudioUrl(AUDIO_URL), true)
  assert.equal(isAllowedAudioUrl('https://evil.example/audio'), false)
  assert.equal(isBoardPath('classes/abc/blackboards/xyz'), true)
  assert.equal(transcriptionFile(WEBM.slice(0, 4), 'audio/webm').filename, 'audio.webm')
  let openaiCalls = 0
  const result = await transcribeStoredAudio({
    url: AUDIO_URL, apiKey: 'k',
    fetchImpl: async (url, options) => {
      if (String(url).includes('openai.com')) {
        openaiCalls += 1
        if ([...options.body.keys()].includes('timestamp_granularities[]')) {
          return { ok: false, status: 400, text: async () => 'timestamp unsupported' }
        }
        return { ok: true, status: 200, text: async () => JSON.stringify({ text: 'hello room' }) }
      }
      return {
        ok: true, status: 200,
        headers: { get: (n) => n === 'content-type' ? 'audio/webm' : n === 'content-length' ? String(WEBM.byteLength) : null },
        arrayBuffer: async () => WEBM.buffer, body: null
      }
    }
  })
  assert.equal(result.segments[0].text, 'hello room')
  assert.equal('words' in result.segments[0], false)
  assert.equal(openaiCalls, 2)
})

test('a compressed (Opus/AAC) file past the 64 KB prefix is sent whole', async () => {
  const file = new Uint8Array(100_000); file.set(WEBM)
  let sentBytes = 0
  await transcribeStoredAudio({ url: AUDIO_URL, apiKey: 'k', fetchImpl: async (url, options) => {
    if (String(url).includes('openai.com')) { sentBytes = options.body.get('file').size; return { ok: true, status: 200, text: async () => '{"text":"hi"}' } }
    const [, a, b] = options.headers.Range.match(/(\d+)-(\d+)/).map(Number), end = Math.min(b, file.length - 1)
    return new Response(file.slice(a, end + 1), { status: 206, headers: { 'content-range': 'bytes ' + a + '-' + end + '/' + file.length } })
  } })
  assert.equal(sentBytes, file.length)
})
