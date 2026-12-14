<button
  type="button"
  aria-label={label}
  class="material-icons overlay-center"
  style="color: rgba(230, 230, 230, 0.8); width: {240 * scaleFactor}px; height: {240 * scaleFactor}px; z-index: 5; font-size: {15 * scaleFactor}rem;"
  on:click|stopPropagation
>
  {icon}
</button>

<script>
  export let icon
  export let scaleFactor = 1
  export let label = undefined
</script>

<style>
  .overlay-center { position: absolute; width: 20px; height: 20px; inset: 0; margin: auto; }
</style>
