import assert from 'node:assert/strict'
import test from 'node:test'
import {
  STALE_AFTER_MS, buildTranscriptRecord, isStale, readCachedTranscript, transcriptDisplay, transcriptGate
} from './transcriptStatus.js'

const NOW = Date.parse('2026-12-03T02:00:00Z')
const ago = (ms) => new Date(NOW - ms).toISOString()
const video = (transcript, extra = {}) => ({ audioDownloadURL: 'https://a/x', audioRefFullPath: 'audio/x', transcript, ...extra })
const show = (v, o = {}) => transcriptDisplay(v, { now: NOW, ...o })

test('stale threshold is longer than the 300s function limit', () => {
  assert.ok(STALE_AFTER_MS > 300_000)
  assert.equal(isStale({ startedAt: ago(60_000) }, NOW), false)
  assert.equal(isStale({ startedAt: ago(STALE_AFTER_MS + 1000) }, NOW), true)
  assert.equal(isStale({}, NOW), true)
  assert.equal(isStale({ startedAt: 'nope' }, NOW), true)
})

test('records have the v2 shape the panel reads', () => {
  assert.deepEqual(buildTranscriptRecord({ status: 'transcribing', audioKey: 'k', now: 'T' }), { v: 2, status: 'transcribing', complete: false, audioKey: 'k', startedAt: 'T' })
  const done = buildTranscriptRecord({ status: 'done', audioKey: 'audio/x', now: 'T', segments: [{ text: 'hi', start: 0, end: 1 }], extra: { model: 'm' } })
  assert.equal(done.complete, true); assert.equal(done.model, 'm')
  assert.equal(readCachedTranscript(video(done)).length, 1)
  const bad = buildTranscriptRecord({ status: 'failed', audioKey: 'k', now: 'T', error: 'x', retryable: false })
  assert.deepEqual([bad.complete, bad.retryable, bad.error], [false, false, 'x'])
})

test('display: ready, transcribing, failed, none', () => {
  const segs = [{ text: 'hi', start: 0, end: 1 }]
  assert.equal(show(video({ v: 2, complete: true, audioKey: 'audio/x', segments: segs })).kind, 'ready')
  const live = show(video({ v: 2, status: 'transcribing', complete: false, audioKey: 'audio/x', startedAt: ago(30_000) }), { isOwner: true })
  assert.deepEqual([live.kind, live.retry, live.message], ['transcribing', null, 'Transcribing…'])
  const failedDoc = show(video({ v: 2, status: 'failed', complete: false, audioKey: 'audio/x', error: 'Too big.', createdAt: ago(1000) }), { isOwner: true })
  assert.deepEqual([failedDoc.kind, failedDoc.message, failedDoc.retry], ['failed', 'Too big.', 'Retry'])
  assert.equal(show(video(undefined), { isOwner: true }).retry, 'Transcribe')
  assert.equal(show(video(undefined)).retry, null)
})

test('display: stale transcribing becomes failed with retry; viewers never get a button', () => {
  const stale = video({ v: 2, status: 'transcribing', complete: false, audioKey: 'audio/x', startedAt: ago(STALE_AFTER_MS + 5000) })
  assert.deepEqual([show(stale, { isOwner: true }).kind, show(stale, { isOwner: true }).retry], ['failed', 'Retry'])
  assert.equal(show(stale).retry, null)
})

test('display: permanent failures and other-audio records have no retry', () => {
  const tooLong = video({ v: 2, status: 'failed', complete: false, audioKey: 'audio/x', error: 'Longer than 30 minutes.', retryable: false })
  assert.deepEqual([show(tooLong, { isOwner: true }).kind, show(tooLong, { isOwner: true }).retry], ['failed', null])
  const other = video({ v: 2, status: 'transcribing', complete: false, audioKey: 'audio/OTHER', startedAt: ago(1000) })
  assert.equal(show(other).kind, 'none')
})

test('display: legacy v2 failure (no status) still reads as failed; local state wins over a stale doc', () => {
  const legacy = video({ v: 2, complete: false, error: 'Could not transcribe this recording.', audioKey: 'audio/x' })
  assert.equal(show(legacy, { isOwner: true }).retry, 'Retry')
  assert.equal(show(legacy, { local: { status: 'transcribing' }, isOwner: true }).kind, 'transcribing')
  assert.equal(show(video(undefined), { local: { status: 'failed', error: 'Offline' } }).message, 'Offline')
})

test('server gate: never redo done, never double-run live, retry stale/failed', () => {
  assert.equal(transcriptGate(null, 'k', NOW), 'go')
  assert.equal(transcriptGate({ complete: true, audioKey: 'k' }, 'k', NOW), 'done')
  assert.equal(transcriptGate({ complete: true, audioKey: 'other' }, 'k', NOW), 'go')
  assert.equal(transcriptGate({ status: 'transcribing', audioKey: 'k', startedAt: ago(10_000) }, 'k', NOW), 'busy')
  assert.equal(transcriptGate({ status: 'transcribing', audioKey: 'k', startedAt: ago(STALE_AFTER_MS + 1) }, 'k', NOW), 'go')
  assert.equal(transcriptGate({ status: 'failed', audioKey: 'k' }, 'k', NOW), 'go')
})
