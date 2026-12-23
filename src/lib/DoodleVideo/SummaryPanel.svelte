<div class="summary-panel" role="region" aria-label="Summary">
  {#if shown}
    <div class="summary-text">
      {#each shown.summary as paragraph}<p>{paragraph}</p>{/each}
    </div>
    {#if shown.quotes.length}
      <h3 class="quotes-title">key quotes</h3>
      <ul class="quotes">
        {#each shown.quotes as quote}
          <li>
            <button type="button" class="stamp" aria-label="Play from {clock(quote.start)}" on:click={() => seek(quote.start)}>{clock(quote.start)}</button>
            <span class="quote">{quote.text}</span>
          </li>
        {/each}
      </ul>
    {/if}
  {:else if display.kind !== 'ready'}
    <TranscriptStatus kind={display.kind} message={display.kind === 'transcribing' ? 'Transcribing… the summary will appear when it is done.' : display.message} />
  {:else if !enoughSpeech(display.segments)}
    <TranscriptStatus message="Not enough speech to summarize." />
  {:else if error}
    <TranscriptStatus kind="failed" message={error} retry="Retry" on:retry={() => { requested = '' }} />
  {:else}
    <TranscriptStatus kind="transcribing" message="Summarizing…" />
  {/if}
</div>

<script>
  import TranscriptStatus from '$lib/DoodleVideo/TranscriptStatus.svelte'
  import { getAuth } from 'firebase/auth'
  import { localTranscripts } from '/src/helpers/transcript.js'
  import { audioKeyOf, transcriptDisplay } from '/src/helpers/transcriptStatus.js'
  import { enoughSpeech, summaryGate, summaryOf } from '/src/helpers/transcriptSummary.js'
  import { playbackPathOf, playPlayback, seekPlayback } from '/src/helpers/playbackClock.js'

  export let videoDoc

  // Videos that were transcribed before summaries existed get theirs here, once, the first time this tab opens.
  let fetched = null, requested = '', error = ''
  $: path = playbackPathOf(videoDoc)
  $: key = path + '|' + audioKeyOf(videoDoc)
  $: display = transcriptDisplay(videoDoc, { local: $localTranscripts[audioKeyOf(videoDoc)] })
  $: shown = summaryOf(videoDoc) || (fetched?.key === key ? fetched.record : null)
  $: if (display.kind === 'ready' && !shown && summaryGate(videoDoc) === 'go' && enoughSpeech(display.segments) && requested !== key) generate(key)

  async function generate (forKey) {
    requested = forKey; error = ''
    try {
      let token = ''
      try { token = (await getAuth().currentUser?.getIdToken()) || '' } catch {}
      const response = await fetch('/api/summarize', {
        method: 'POST', headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
        body: JSON.stringify({ path: videoDoc.path })
      })
      const body = await response.json().catch(() => ({}))
      if (body.summary) fetched = { key: forKey, record: body.summary }
      else if (!body.busy) error = body.error || 'Could not summarize this video.'
    } catch { error = 'Could not summarize this video.' }
  }

  const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
  function seek (time) { seekPlayback(path, time); playPlayback(path, time) }
</script>

<style>
  .summary-panel { padding: 4px 2px 8px; color: inherit; text-align: left; }
  .summary-text { padding: 10px 14px 0; max-width: 38rem; font-size: 1.0625rem; line-height: 1.7; }
  .summary-text p { margin: 0 0 0.8em; }
  .quotes-title { margin: 6px 14px 4px; font-size: 0.875rem; font-weight: 600; text-transform: lowercase; opacity: 0.7; }
  .quotes { list-style: none; margin: 0; padding: 0 14px 12px; display: flex; flex-direction: column; row-gap: 10px; }
  .quotes li { display: flex; align-items: baseline; column-gap: 10px; line-height: 1.55; }
  .quote { flex: 1; min-width: 0; }
  .stamp {
    flex: none; padding: 1px 8px; font: inherit; font-size: 0.875rem; font-variant-numeric: tabular-nums; color: inherit; cursor: pointer;
    background: transparent; border: 1px solid currentColor; border-radius: 12px;
  }
  .stamp:hover, .stamp:focus-visible { background: rgba(127, 127, 127, 0.15); outline: none; }
</style>
