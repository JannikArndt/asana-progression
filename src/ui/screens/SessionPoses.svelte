<script lang="ts">
  import { clampColumns, viewport, type ColumnRange } from '../viewport.svelte';
  import ColumnStepper from '../components/ColumnStepper.svelte';
  import { offerShareLink, server } from '../state/server.svelte';
  import LazyAsset from '../components/LazyAsset.svelte';
  import TinyFrame from '../components/TinyFrame.svelte';
  import HoldViewer from '../components/HoldViewer.svelte';
  import CropEditor from '../components/CropEditor.svelte';
  import FrameScrubber from '../components/FrameScrubber.svelte';
  import VideoFinder from '../components/VideoFinder.svelte';
  import CropExportNotice from '../components/CropExportNotice.svelte';
  import { displayCrop, gridSlots, repLabel, sessionItems, typicalAspect, type ProgressionItem } from '../../progression';
  import { app } from '../state/app.svelte';
  import { router, routeHash } from '../state/router.svelte';
  import { capture } from '../state/capture.svelte';
  import { cropExport } from '../state/crop-export.svelte';
  import { chooseBestFrame, setManualCrop } from '../state/hold-actions';
  import { placeLabel } from '../state/session-data';
  import { formatDay } from '../format';

  interface Props {
    id: string;
  }
  let { id }: Props = $props();

  // Phone 1–3 columns, desktop 2–8 (an even count keeps R and L of an asana side by side).
  const COLUMNS_KEY = 'asana.sessionPoses.columns';
  const WIDE_KEY = 'asana.sessionPoses.columnsWide';
  const PHONE_COLS: ColumnRange = { min: 1, max: 3, initial: 2 };
  const WIDE_COLS: ColumnRange = { min: 2, max: 8, initial: 4 };
  function saved(key: string, r: ColumnRange): number {
    try {
      const v = localStorage.getItem(key);
      return clampColumns(v === null ? undefined : Number(v) || undefined, r);
    } catch {
      return r.initial;
    }
  }
  let phoneColumns = $state(saved(COLUMNS_KEY, PHONE_COLS));
  let wideColumns = $state(saved(WIDE_KEY, WIDE_COLS));
  const columns = $derived(viewport.wide ? wideColumns : phoneColumns);
  $effect(() => {
    try {
      localStorage.setItem(COLUMNS_KEY, String(phoneColumns));
      localStorage.setItem(WIDE_KEY, String(wideColumns));
    } catch {
      /* private mode */
    }
  });

  const session = $derived(app.sessions.find((s) => s.id === id));
  /** The session's labeled holds in practice order. */
  const items = $derived(sessionItems(id, app.holds, app.sessions, app.assets));
  const tileAspect = $derived(typicalAspect(items));
  /** R and L of one asana share a row: empty cells where needed. */
  const slots = $derived(gridSlots(items, columns));
  const withStills = $derived(items.filter((i) => i.still).length);
  const place = $derived(session ? placeLabel(session) : null);
  const scope = $derived(`session:${id}`);
  const nameById = $derived(new Map(app.asanas.map((a) => [a.id, a.name])));
  const nameOf = (item: ProgressionItem) => nameById.get(item.hold.asanaId) ?? 'Unknown asana';

  let viewerIndex = $state<number | null>(null);
  let editing = $state<ProgressionItem | null>(null);
  let framing = $state<ProgressionItem | null>(null);
  let attachMessage = $state<string | null>(null);

  // Capture missing stills of this session when the video files are available.
  let requested = false;
  $effect(() => {
    if (!app.ready || requested) return;
    requested = true;
    capture.request(app.holds.filter((h) => h.sessionId === id));
  });

  const waiting = $derived.by(() => {
    const ids = capture.waitingForFile(app.holds.filter((h) => h.sessionId === id));
    return app.videos.filter((v) => ids.has(v.id));
  });
  const waitingHolds = $derived(items.filter((i) => capture.status[i.hold.id] === 'needs-file').length);

  function exportCrops() {
    if (!session) return;
    void cropExport.prepare(scope, items, `asana-progression-${session.date.slice(0, 10)}`);
  }

  async function setCover(item: ProgressionItem) {
    if (!session) return;
    const { coverHoldId: _, ...rest } = session;
    await app.saveSession(session.coverHoldId === item.hold.id ? rest : { ...rest, coverHoldId: item.hold.id });
  }

  async function setComplete(complete: boolean) {
    if (!session) return;
    const { complete: _, ...rest } = session;
    await app.saveSession(complete ? { ...rest, complete } : rest);
  }

  function caption(item: ProgressionItem): string {
    return [item.hold.side, repLabel(item) ? `rep ${repLabel(item)}` : ''].filter(Boolean).join(' · ');
  }
</script>

<main class="poses">
  <header class="top">
    {#if session?.complete}
      <a class="btn quiet" href={routeHash({ name: 'home', tab: 'sessions' })}>‹ Sessions</a>
    {:else}
      <a class="btn quiet" href={routeHash({ name: 'session', id })}>‹ Session</a>
    {/if}
    <span class="links">
      {#if withStills}
        <button class="btn quiet" type="button" onclick={exportCrops} disabled={!!cropExport.preparing}>Export</button>
      {/if}
      {#if server.mode === 'server' && server.signedIn && session && withStills}
        <button class="btn quiet" type="button" onclick={() => offerShareLink('session', id, formatDay(session!.date))}>Share</button>
      {/if}
      {#if session?.complete}<a class="btn quiet" href={routeHash({ name: 'session', id })}>Edit</a>{/if}
    </span>
  </header>

  {#if session}
    <div class="title">
      <h2>{formatDay(session.date, true)}</h2>
      <p class="muted small">{items.length} {items.length === 1 ? 'pose' : 'poses'}{place ? ` · ${place}` : ''}</p>
    </div>

    {#if items.length}
      <div class="actions">
        {#if withStills}<a class="btn" href={routeHash({ name: 'session-crops', id })}>Improve crops</a>{/if}
        {#if session.complete}
          <button class="btn quiet" type="button" onclick={() => setComplete(false)}>Completely labeled ✓</button>
        {:else}
          <button class="btn quiet" type="button" onclick={() => setComplete(true)}>Mark as completely labeled</button>
        {/if}
      </div>
      {#if viewport.wide}
        <div><ColumnStepper value={columns} min={WIDE_COLS.min} max={WIDE_COLS.max} onchange={(n) => (wideColumns = clampColumns(n, WIDE_COLS))} /></div>
      {:else}
        <div class="segmented" role="radiogroup" aria-label="Columns">
          {#each [1, 2, 3] as n (n)}
            <button type="button" role="radio" aria-checked={columns === n} class={{ on: columns === n }} onclick={() => (phoneColumns = n)}>{n} {n === 1 ? 'column' : 'columns'}</button>
          {/each}
        </div>
      {/if}
    {/if}

    {#if waiting.length || attachMessage}
      <div class="card notice">
        {#if waiting.length}
          <p class="small">
            {waitingHolds}
            {waitingHolds === 1 ? 'hold has' : 'holds have'} no full-resolution still yet. Select the video{waiting.length === 1 ? '' : 's'} to capture
            {waitingHolds === 1 ? 'it' : 'them'}.
          </p>
          <VideoFinder videos={waiting} onresult={(m) => (attachMessage = m)} />
        {/if}
        {#if attachMessage}<p class="small" aria-live="polite">{attachMessage}</p>{/if}
      </div>
    {/if}

    <CropExportNotice {scope} />

    {#if !items.length}
      <p class="muted">No holds labeled in this session yet. <a href={routeHash({ name: 'session', id })}>Label them in the review.</a></p>
    {:else}
      <ol class="grid" style:--cols={columns}>
        {#each slots as i, k (i === null ? `gap-${k}` : items[i]!.hold.id)}
          {#if i === null}
            <li class="gap" aria-hidden="true"></li>
          {:else}
          {const item = $derived(items[i]!)}
          {const sum = $derived(app.summaries[item.hold.videoId])}
          {const name = $derived(nameOf(item))}
          <li>
            <button class="tile" type="button" onclick={() => (viewerIndex = i)}>
              <LazyAsset asset={columns >= 3 ? (item.thumb ?? item.still) : item.still} crop={displayCrop(item.hold)} aspect={tileAspect} alt={name}>
                {#snippet fallback()}
                  <div class="placeholder" style:aspect-ratio={tileAspect}>
                    {#if sum}
                      <TinyFrame videoId={item.hold.videoId} frameWidth={sum.frameWidth} frameHeight={sum.frameHeight} index={Math.round(item.hold.bestS * sum.sampleHz)} alt="" />
                    {/if}
                  </div>
                {/snippet}
              </LazyAsset>
              <span class="tile-caption">
                <span class="name">{name}</span>
                {#if caption(item)}<span class="meta tabular">{caption(item)}</span>{/if}
              </span>
            </button>
          </li>
          {/if}
        {/each}
      </ol>
    {/if}
  {:else if app.ready}
    <p class="muted">This session no longer exists.</p>
  {/if}
</main>

{#if viewerIndex !== null && session}
  <HoldViewer
    {items}
    bind:index={viewerIndex}
    compareId={null}
    title={formatDay(session.date)}
    heading={nameOf}
    covered={!!editing || !!framing}
    onedit={(item) => (editing = item)}
    onframe={(item) => (framing = item)}
    onsession={() => router.go({ name: 'session', id })}
    oncover={setCover}
    coverId={session.coverHoldId}
    onclose={() => (viewerIndex = null)}
  />
{/if}

{#if framing}
  {const hold = $derived(app.holds.find((h) => h.id === framing!.hold.id) ?? framing.hold)}
  {const sum = $derived(app.summaries[hold.videoId])}
  {#if sum}
    <!-- Sheets sit below full-screen overlays; this one opens from the viewer. -->
    <div class="above-viewer">
      <FrameScrubber
        title="Choose frame · {nameOf(framing)}"
        confirmLabel="Use this frame"
        videoId={hold.videoId}
        frameWidth={sum.frameWidth}
        frameHeight={sum.frameHeight}
        sampleHz={sum.sampleHz}
        fromS={hold.startS}
        toS={hold.endS}
        valueS={hold.bestS}
        marks={sum.candidates.find((c) => c.holdId === hold.id)?.alternatesS ?? []}
        onconfirm={async (t) => {
          const holdId = hold.id;
          framing = null;
          await chooseBestFrame(holdId, t);
        }}
        onclose={() => (framing = null)}
      />
    </div>
  {/if}
{/if}

{#if editing?.still}
  {const hold = $derived(app.holds.find((h) => h.id === editing!.hold.id) ?? editing.hold)}
  <CropEditor
    {hold}
    still={editing.still}
    title="Crop · {nameOf(editing)}"
    onsave={async (manual) => {
      await setManualCrop(hold.id, manual);
      editing = null;
    }}
    onclose={() => (editing = null)}
  />
{/if}

<style>
  .poses {
    padding: calc(var(--space-2) + var(--safe-top)) calc(var(--space-4) + var(--safe-right)) calc(var(--space-7) + var(--safe-bottom))
      calc(var(--space-4) + var(--safe-left));
    max-width: 960px;
    margin: 0 auto;
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  .top {
    display: flex;
    justify-content: space-between;
    margin: 0 calc(-1 * var(--space-3));
  }

  .top a {
    text-decoration: none;
  }

  .links {
    display: flex;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .actions a {
    text-decoration: none;
  }

  .title {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }

  .small {
    font-size: var(--text-s);
  }

  .segmented {
    display: grid;
    grid-auto-columns: 1fr;
    grid-auto-flow: column;
    padding: 2px;
    border-radius: var(--radius-m);
    background: var(--color-neutral-tint);
  }

  .segmented button {
    min-height: 40px;
    padding: 0 var(--space-3);
    white-space: nowrap;
    border: 0;
    border-radius: calc(var(--radius-m) - 2px);
    background: transparent;
    font-weight: var(--weight-medium);
    color: var(--color-text-2);
  }

  .segmented button.on {
    background: var(--color-raised);
    color: var(--color-text);
  }

  .notice {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-3) var(--space-4);
  }

  .notice p {
    margin: 0;
  }

  .grid {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
    gap: var(--space-4) var(--space-2);
  }

  .tile {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    padding: 0;
    border: 0;
    background: transparent;
    text-align: left;
    color: inherit;
  }

  .tile-caption {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .name {
    font-size: var(--text-s);
    font-weight: var(--weight-medium);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .meta {
    font-size: var(--text-xs);
    color: var(--color-text-2);
  }

  .placeholder {
    position: relative;
    width: 100%;
    overflow: hidden;
    border-radius: var(--radius-m);
    background: var(--color-neutral-tint);
  }

  .placeholder :global(canvas) {
    display: block;
    width: 100%;
    height: auto;
    opacity: 0.6;
  }

  .above-viewer {
    position: relative;
    z-index: 70;
  }

  @media (min-width: 1000px) {
    .poses {
      max-width: 1440px;
      padding-left: var(--space-6);
      padding-right: var(--space-6);
    }
    .card.notice {
      max-width: 720px;
    }
  }

  @media (hover: hover) and (pointer: fine) {
    .grid button {
      cursor: zoom-in;
    }
  }
</style>
