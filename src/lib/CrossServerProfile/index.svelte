<div style="margin-top: var(--height-navbar); padding: 2vw;">
  <div style="padding: 0vw 2vw; display: flex; gap: 12px;">
    <div style="flex-basis: 48px;">
      <CreatorCircularAvatar seed={profileUID} color={creatorDoc.beaverProfilePicColor || ''} />
    </div>

    <div style="display: flex; flex-direction: column; gap: 4px;">
      <input
        style="font-size: var(--fs-l); width: 100%; border: none; background: transparent; padding: 0;"
        aria-label="Profile name" placeholder="Your name" maxlength="100"
        value={creatorDoc.name || ''} readonly={$user.uid !== profileUID}
        on:change={saveProfileName} on:keydown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
      >

      <div style="max-width: 60ch;">
        <TextAreaAutoResizing value={creatorDoc.bio || ''}/>
      </div>
    </div>

    {#if creatorDoc.uid && $user.uid !== profileUID}
      <button
        style="background: {isSubscribed ? 'rgb(230, 230, 230)' : '#5d0068'}; color: {isSubscribed ? 'black' : 'white'}; padding: 8px 20px; border-radius: 24px; font-weight: 500; height: fit-content;"
        on:click={toggleSubscribe}
      >
        {isSubscribed ? 'Subscribed' : 'Subscribe'}
      </button>
    {/if}
  </div>

  <div style="margin-top: 36px"></div>

  {#if allVideos}
    <div class="video-grid" bind:clientWidth={gridWidth}>
      {#each allVideos as video (video.id)}
        <div>
          <div class="youtube-video-title limit-to-three-lines">
            {video.description || video.roomName || ''}
          </div>

          {#if videoWidth}
            <GeneralizedVideoDisplay
              {video}
              {videoWidth}
              forceCommentsClosed={true}
              classID={quickGetClassIDFrom(video)}
              willDisplayCreatorCard={false}
            />
          {/if}
        </div>
      {/each}
    </div>
  {/if}
</div>

<script>
  import { onMount } from 'svelte'
  import { collectionGroup, query, where, orderBy, limit, getFirestore, arrayUnion, arrayRemove } from "firebase/firestore"
  import { getFirestoreQuery, getFirestoreDoc, getFirestoreCollection, updateFirestoreDoc } from '/src/helpers/crud.js'
  import CreatorCircularAvatar from '$lib/DoodleVideo/CreatorCircularAvatar.svelte'
  import GeneralizedVideoDisplay from '$lib/DoodleVideo/GeneralizedVideoDisplay.svelte'
  import TextAreaAutoResizing from '$lib/Reusable/TextAreaAutoResizing.svelte'
  import { user } from '/src/store.js'

  export let profileUID

  const GRID_MIN = 336
  const GRID_GAP = 48

  let allVideos = null
  let gridWidth = 0
  let creatorDoc = {} // AF {} is not a creator

  $: isSubscribed = !!$user.uid && (creatorDoc.subscriberUIDs || []).includes($user.uid)

  onMount(async () => {
    creatorDoc = await getFirestoreDoc(`/users/${profileUID}`)
    await fetchMostRecentVideos()
  })

  $: videoWidth = columnWidth(gridWidth)

  function columnWidth (w) {
    if (!w) return 0
    const cols = Math.max(1, Math.floor((w + GRID_GAP) / (GRID_MIN + GRID_GAP)))
    return Math.floor((w - GRID_GAP * (cols - 1)) / cols)
  }

  function quickGetClassIDFrom (video) {
    const classID = video.path.split('/')[1]
    return classID
  }

  async function fetchMostRecentVideos () {
    const db = getFirestore()

    const museums = query(
      collectionGroup(db, 'blackboards'),
      where('creatorUID', '==', profileUID),
      orderBy('date', 'desc'),
      limit(15)
    )

    const finalResult = await getFirestoreQuery(museums)
    allVideos = await withRoomNames(finalResult.sort((a, b) => new Date(b.date) - new Date(a.date)))
  }

  // Boards usually have no description; their room (same id, or listing the board) has the name.
  async function withRoomNames (videos) {
    const classIDs = [...new Set(videos.map(quickGetClassIDFrom))]
    const roomsByClass = {}
    await Promise.all(classIDs.map(async (classID) => {
      roomsByClass[classID] = await getFirestoreCollection(`classes/${classID}/rooms`)
    }))
    return videos.map((video) => {
      const rooms = roomsByClass[quickGetClassIDFrom(video)] || []
      const room = rooms.find((room) => room.id === video.id || (room.blackboards || []).includes(video.id))
      return { ...video, roomName: room?.name || '' }
    })
  }

  async function saveProfileName (e) {
    const name = e.currentTarget.value.trim()
    if (!name || name === creatorDoc.name) {
      e.currentTarget.value = creatorDoc.name || ''
      return
    }
    await updateFirestoreDoc(`users/${profileUID}`, { name })
    creatorDoc = { ...creatorDoc, name }
  }

  async function toggleSubscribe () {
    if (!$user.uid) { alert('Sign in to subscribe'); return }
    await updateFirestoreDoc(`users/${profileUID}`, {
      subscriberUIDs: isSubscribed ? arrayRemove($user.uid) : arrayUnion($user.uid)
    })
    creatorDoc = await getFirestoreDoc(`/users/${profileUID}`)
  }
</script>

<style>
  .video-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(336px, 1fr));
    gap: 48px;
  }

  .youtube-video-title {
    font-weight: 600;
    font-size: var(--fs-xs);
    width: 100%;
    margin-bottom: 0.2vw;
  }

  /* https://stackoverflow.com/questions/33058004/applying-an-ellipsis-to-multiline-text */
  .limit-to-three-lines {
    display: -webkit-box;
    -webkit-line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
</style>
