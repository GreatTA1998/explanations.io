<div class="transcript-status" role="status">
  <p class="message" class:is-failed={kind === 'failed'}>{message}</p>
  {#if retry}
    <button type="button" class="retry" on:click={() => dispatch('retry')}>{retry}</button>
  {/if}
</div>

<script>
  import { createEventDispatcher } from 'svelte'

  export let kind = 'none' // 'transcribing' | 'failed' | 'none'
  export let message = ''
  export let retry = null // button label, or null for no button

  const dispatch = createEventDispatcher()
</script>

<style>
  .transcript-status { margin: 8px 12px; font-size: 1rem; line-height: 1.65; color: inherit; }
  .message { margin: 0; }
  .message.is-failed { opacity: 0.85; }
  .retry {
    margin-top: 8px; padding: 4px 14px; font: inherit; color: inherit; cursor: pointer;
    background: transparent; border: 1px solid currentColor; border-radius: 6px;
  }
  .retry:hover, .retry:focus-visible { background: rgba(127, 127, 127, 0.15); outline: none; }
</style>
