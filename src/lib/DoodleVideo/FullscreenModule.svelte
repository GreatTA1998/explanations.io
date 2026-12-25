<div class="player">
  <DynamicLayout videoWidth={previewWidth} isDrawerOpen={commentsOpen} let:stageWidth={canvasWidth}>
    <slot slot="video" {toggleComments} {commentsOpen} {canvasWidth} canvasHeight={canvasWidth * 3/4}>
    </slot>

    <div slot="comments-section">
      <CommentsColumn videoDoc={boardDoc} />
    </div>
  </DynamicLayout>
</div>

<script>
  import CommentsColumn from '$lib/DoodleVideo/CommentsColumn.svelte'
  import DynamicLayout from '$lib/DoodleVideo/DynamicLayout.svelte'

  export let previewWidth = window.innerWidth * 0.35
  export let boardDoc
  export let forceCommentsClosed = false

  let commentsOpen = forceCommentsClosed ? false : Boolean(boardDoc && boardDoc.isMultiboard)

  function toggleComments () {
    commentsOpen = !commentsOpen
  }
</script>

<style>
  .player { position: relative; }
</style>
