<div style="margin-top: var(--height-navbar); padding: 2vw;">
  <div style="padding: 0vw 2vw; display: flex; gap: 12px;">
    <div style="flex-basis: 48px;">
      <CreatorCircularAvatar seed={profileUID} color={creatorDoc.beaverProfilePicColor || ''} />
    </div>

    <div style="display: flex; flex-direction: column; gap: 4px;">
      {#if isOwnProfile}
        <input
          class="profile-name-input" aria-label="Profile name" placeholder="Your name" maxlength="100" autocomplete="off"
          bind:value={nameDraft} disabled={savingName}
          on:blur={saveProfileName} on:keydown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
        >
      {:else}
        <div style="font-size: var(--fs-l);">
          {creatorDoc.name || ''}
        </div>
      {/if}

      <div style="max-width: 60ch;">
        <TextAreaAutoResizing value={creatorDoc.bio || ''}/>
      </div>

      <div style="display: flex; align-items: center; gap: 8px; padding: 12px 0px; flex-wrap: wrap;">
        {#if teachingServers}
          <button on:click={() => currentServerID = ''} 
            class="ux-filter-chip" class:highlighted-chip={currentServerID === ''}
          >
            Recent videos
          </button>  

          {#each teachingServers as server (server.id)}
            <button on:click={() => currentServerID = server.id} 
              class="ux-filter-chip" class:highlighted-chip={currentServerID === server.id}
            >
              {server.name}
            </button>
          {/each}
        {/if}
      </div>
    </div>
    
    {#if creatorDoc.uid && !isOwnProfile}
      <button class="subscribe-button" class:subscribed={isSubscribed} on:click={toggleSubscribe}>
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
  import { collection, collectionGroup, query, where, orderBy, limit, getFirestore, arrayUnion, arrayRemove } from "firebase/firestore"
  import { getFirestoreQuery, getFirestoreDoc, getFirestoreCollection, updateFirestoreDoc } from '/src/helpers/crud.js'
  import CreatorCircularAvatar from '$lib/DoodleVideo/CreatorCircularAvatar.svelte'
  import GeneralizedVideoDisplay from '$lib/DoodleVideo/GeneralizedVideoDisplay.svelte'
  import { user } from '/src/store.js'
  import TextAreaAutoResizing from '$lib/Reusable/TextAreaAutoResizing.svelte'

  export let profileUID

  const GRID_MIN = 336
  const GRID_GAP = 48

  let allVideos = null
  let gridWidth = 0
  let creatorDoc = {} // AF {} is not a creator
  let teachingServers = null
  let currentServerID = ''
  let nameDraft = ''
  let savingName = false

  $: isOwnProfile = !!$user.uid && $user.uid === profileUID
  $: isSubscribed = !!$user.uid && (creatorDoc.subscriberUIDs || []).includes($user.uid)

  onMount(fetchCreatorAndServers)

  $: videoWidth = columnWidth(gridWidth)

  $: {
    if (currentServerID) fetchCreatorVideosFromServer(currentServerID)
    else fetchMostRecentVideos()
  }

  function columnWidth (w) {
    if (!w) return 0
    const cols = Math.max(1, Math.floor((w + GRID_GAP) / (GRID_MIN + GRID_GAP)))
    return Math.floor((w - GRID_GAP * (cols - 1)) / cols)
  }

  function quickGetClassIDFrom (video) {
    const classID = video.path.split('/')[1]
    return classID
  }

  async function fetchCreatorVideosFromServer (serverID) {
    allVideos = []
    const db = getFirestore()

    const q = query(
      collection(db, 'classes', serverID, 'blackboards'),
      where('creatorUID', '==', profileUID),
    )

    const finalResult = await getFirestoreQuery(q)
    const sorted = finalResult.sort((a, b) => new Date(b.date) - new Date(a.date))
    allVideos = await withRoomNames(sorted)
  }

  async function fetchCreatorAndServers () {
    const temp = await getFirestoreDoc(`/users/${profileUID}`)
    creatorDoc = temp
    nameDraft = temp.name || ''

    // fetch servers
    const temp2 = []
    for (const serverID of creatorDoc.teachingServerIDs) {
      const classDoc = await getFirestoreDoc(`/classes/${serverID}`)
      temp2.push(classDoc)
    }
    teachingServers = temp2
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
    const sorted = finalResult.sort((a, b) => new Date(b.date) - new Date(a.date))
    allVideos = await withRoomNames(sorted)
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

  async function saveProfileName () {
    const name = nameDraft.trim()
    if (savingName || !isOwnProfile) return
    if (!name || name === creatorDoc.name) { nameDraft = creatorDoc.name || ''; return }
    savingName = true
    try {
      await updateFirestoreDoc(`users/${profileUID}`, { name })
      creatorDoc = { ...creatorDoc, name }
      nameDraft = name
    } finally { savingName = false }
  }

  async function toggleSubscribe () {
    if (!$user.uid) { alert('Sign in to subscribe'); return }
    const subscriberUIDs = creatorDoc.subscriberUIDs || []
    await updateFirestoreDoc(`users/${profileUID}`, {
      subscriberUIDs: isSubscribed ? arrayRemove($user.uid) : arrayUnion($user.uid)
    })
    creatorDoc = { ...creatorDoc, subscriberUIDs: isSubscribed
      ? subscriberUIDs.filter((uid) => uid !== $user.uid)
      : [...subscriberUIDs, $user.uid] }
  }
</script>

<style>
  .ux-filter-chip {
    border-radius: 24px;
    font-size: var(--fs-300);
    padding: 6px 12px;
    background-color: rgb(220, 220, 220);
    color: rgb(49, 44, 70);
  }

  .highlighted-chip {
    color: black;
    font-weight: 600;
    background-color: #F7C686;
  }

  .profile-name-input {
    font-size: var(--fs-l);
    font-family: inherit;
    color: inherit;
    border: 1px solid transparent;
    border-radius: 6px;
    padding: 0 4px;
    margin-left: -4px;
    background: transparent;
    width: 100%;
    box-sizing: border-box;
  }

  .profile-name-input:hover, .profile-name-input:focus {
    border-color: rgba(0, 0, 0, 0.16);
    outline: none;
  }

  .subscribe-button {
    background: #5d0068;
    color: white;
    padding: 0 20px;
    height: 40px;
    border-radius: 24px;
    border: none;
    font-weight: 500;
    font-size: 15px;
    width: fit-content;
    cursor: pointer;
  }

  .subscribe-button.subscribed {
    background: rgb(230, 230, 230);
    color: black;
  }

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
