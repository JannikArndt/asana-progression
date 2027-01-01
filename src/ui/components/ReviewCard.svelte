<script lang="ts">
  import TinyFrame from './TinyFrame.svelte';
  import AssetImage from './AssetImage.svelte';
  import type { Asset } from '../../model';
  import type { CaptureStatus } from '../state/capture.svelte';
  import { effectiveCrop } from '../state/capture-plan';
  import { formatDuration, formatTime } from './timeline';
  import type { Suggestion } from '../../labeling';
  import type { SessionEntry } from '../state/session-data';
  import type { RepInfo } from '../../progression';

  interface Props {
    entry: SessionEntry;
    number: number;
    /** Start of the card's video on the session timeline: times are shown in session time. */
    offsetS?: number;
    suggestion: Suggestion | undefined;
    nameOf: (asanaId: string) => string;
    frame: { width: number; height: number; hz: number };
    selected: boolean;
    thumb?: Asset | undefined;
    captureStatus?: CaptureStatus | undefined;
    /** Message of a failed capture (with status 'done': the still was saved, the clip failed). */
    captureError?: string | undefined;
    rep?: RepInfo | undefined;
    /** Holds the template expects in place of this card (≥ 2 offers a split). */
    expected?: number | undefined;
    onsplit?: (k: number) => void;
    /** Thumbnail menu actions; a missing callback hides its entry (no entries: the tap only selects). */
    onframe?: (() => void) | undefined;
    oncrop?: (() => void) | undefined;
    onfullframe?: (() => void) | undefined;
    onselect: () => void;
    onconfirm: () => void;
    onpick: () => void;
    onmore: () => void;
  }
  let { entry, number, offsetS = 0, suggestion, nameOf, frame, selected, thumb, captureStatus, captureError, rep, expected, onsplit, onframe, oncrop, onfullframe, onselect, onconfirm, onpick, onmore }: Props = $props();
  const statusText: Record<CaptureStatus, string> = {
    queued: 'Waiting to save still…',
    capturing: 'Saving still and clip…',
    done: '',
    error: 'Saving the still failed',
    'needs-file': 'Select the video again to save the still',
  };

  const c = $derived(entry.candidate);
  /** "Not a pose" candidates are not shown as cards (their gap row brings them back). */
  const status = $derived(c.status === 'labeled' && entry.hold ? 'labeled' : 'open');
  const label = $derived(
    status === 'labeled'
      ? `${nameOf(entry.hold!.asanaId)}${entry.hold!.side ? ` ${entry.hold!.side}` : ''}`
      : suggestion
        ? `${nameOf(suggestion.asanaId)}${suggestion.side ? ` ${suggestion.side}` : ''}`
        : null,
  );

  // ----- thumbnail menu: a tap selects the hold on the timeline and offers frame actions -----
  const menuItems = $derived(
    [
      onframe && { id: 'frame', label: 'Choose frame…', run: onframe },
      oncrop && status === 'labeled' && thumb && { id: 'crop', label: 'Edit crop…', run: oncrop },
      onfullframe && { id: 'full', label: 'Full-resolution frame', run: onfullframe },
    ].filter((x): x is { id: string; label: string; run: () => void } => !!x),
  );
  let menuOpen = $state(false);
  let thumbWrap = $state<HTMLDivElement>();

  function onThumb() {
    onselect();
    if (menuItems.length) menuOpen = !menuOpen;
  }

  function choose(run: () => void) {
    menuOpen = false;
    run();
  }

  $effect(() => {
    if (!menuOpen) return;
    const outside = (e: PointerEvent) => {
      if (thumbWrap && !thumbWrap.contains(e.target as Node)) menuOpen = false;
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && (menuOpen = false);
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('keydown', key);
    };
  });
</script>

<article id="card-{entry.key}" class={['card review', status, { selected }]} data-status={status}>
  <div class="thumb-wrap" bind:this={thumbWrap}>
    <button
      class="thumb"
      type="button"
      onclick={onThumb}
      aria-label={menuItems.length ? `Frame actions for hold ${number}` : `Show hold ${number} on the timeline`}
      aria-haspopup={menuItems.length ? 'menu' : undefined}
      aria-expanded={menuItems.length ? menuOpen : undefined}
    >
      {#if status === 'labeled' && thumb && entry.hold}
        <AssetImage asset={thumb} crop={effectiveCrop(entry.hold)} aspect={frame.width / frame.height} alt="Hold {number}" />
      {:else}
        <TinyFrame
          videoId={entry.videoId}
          frameWidth={frame.width}
          frameHeight={frame.height}
          index={Math.round(c.bestS * frame.hz)}
          alt="Best frame of hold {number}"
        />
      {/if}
    </button>
    {#if menuOpen}
      <div class="menu" role="menu" aria-label="Hold {number}">
        {#each menuItems as m (m.id)}
          <button type="button" role="menuitem" onclick={() => choose(m.run)}>{m.label}</button>
        {/each}
      </div>
    {/if}
  </div>
  <div class="info">
    <div class="meta tabular">
      <span>{formatTime(offsetS + c.startS)}–{formatTime(offsetS + c.endS)}</span>
      <span class="faint">· {formatDuration(c.endS - c.startS)}</span>
      <button class="more" type="button" onclick={onmore} aria-label="More actions for hold {number}">•••</button>
    </div>
    {#if status === 'labeled'}
      <button class="label done" type="button" onclick={onpick}>
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
        <span>{label}</span>
        {#if rep && rep.of > 1}<span class="rep tabular" aria-label="rep {rep.rep} of {rep.of}">{rep.rep}/{rep.of}</span>{/if}
      </button>
      {#if captureStatus && statusText[captureStatus]}
        <span class="capture {captureStatus}" data-capture={captureStatus}
          >{statusText[captureStatus]}{captureStatus === 'error' && captureError ? `: ${captureError}` : ''}</span
        >
      {:else if captureStatus === 'done'}
        {#if captureError}
          <span class="capture" data-capture="done">Still saved; {captureError.replace(/^Clip: /, 'the clip failed: ')}</span>
        {:else}
          <span class="visually-hidden" data-capture="done">Still saved</span>
        {/if}
      {/if}
    {:else}
      <div class="row">
        <button class="label suggested" type="button" onclick={onpick}>{label ?? 'Choose label…'}</button>
        {#if suggestion}
          <button class="confirm" type="button" onclick={onconfirm} aria-label="Confirm {label}">
            <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true"><path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" /></svg>
          </button>
        {/if}
      </div>
      {#if expected && onsplit}
        <button class="hint" type="button" onclick={() => onsplit(expected)}>Template expects {expected} holds here · Split</button>
      {/if}
    {/if}
  </div>
</article>

<style>
  .review {
    display: grid;
    grid-template-columns: minmax(0, 40%) minmax(0, 1fr);
    gap: var(--space-3);
    padding: var(--space-2);
    transition: border-color var(--duration) var(--ease), opacity var(--duration) var(--ease);
    scroll-margin: var(--space-6);
  }

  .review.selected {
    border-color: var(--color-accent);
  }

  .hint {
    align-self: flex-start;
    min-height: var(--touch);
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--color-accent-strong);
    font-size: var(--text-s);
    text-align: left;
  }

  .rep {
    margin-left: var(--space-1);
    padding: 0 var(--space-1);
    border-radius: var(--radius-s);
    background: var(--color-accent-tint);
    font-size: var(--text-s);
    color: var(--color-text-2);
  }

  .thumb-wrap {
    position: relative;
    align-self: center;
  }

  .thumb {
    display: block;
    width: 100%;
    padding: 0;
    border: 0;
    background: transparent;
  }

  /* Anchored below the thumbnail, above the next cards. */
  .menu {
    position: absolute;
    top: calc(100% + var(--space-1));
    left: 0;
    z-index: 5;
    min-width: 200px;
    display: flex;
    flex-direction: column;
    padding: var(--space-1) 0;
    border: 1px solid var(--color-hairline);
    border-radius: var(--radius-m);
    background: var(--color-surface);
    box-shadow: 0 6px 20px rgba(29, 28, 26, 0.12);
    animation: pop var(--duration-fast) var(--ease);
  }

  .menu button {
    min-height: var(--touch);
    padding: 0 var(--space-4);
    border: 0;
    background: transparent;
    color: var(--color-text);
    font-size: var(--text-m);
    text-align: left;
  }

  .menu button + button {
    border-top: 1px solid var(--color-hairline);
  }

  .menu button:active {
    background: var(--color-neutral-tint);
  }

  @keyframes pop {
    from {
      opacity: 0;
      transform: translateY(-4px);
    }
  }

  .info {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: var(--space-2);
    min-width: 0;
  }

  .meta {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    font-size: var(--text-s);
    color: var(--color-text-2);
  }

  .more {
    margin-left: auto;
    min-width: var(--touch);
    min-height: 32px;
    border: 0;
    background: transparent;
    color: var(--color-text-3);
    letter-spacing: 1px;
  }

  .row {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }

  .label {
    min-height: var(--touch);
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-m);
    font-weight: var(--weight-medium);
    line-height: 1.25;
    text-align: left;
    max-width: 100%;
    overflow-wrap: anywhere;
  }

  .label.suggested {
    flex: 1;
    min-width: 0;
    border: 1px dashed var(--color-accent);
    background: var(--color-surface);
    color: var(--color-accent-strong);
  }

  .label.done {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    align-self: flex-start;
    border: 0;
    background: var(--color-accent-tint);
    color: var(--color-accent-strong);
  }


  .confirm {
    flex: none;
    width: var(--touch);
    height: var(--touch);
    border: 0;
    border-radius: 50%;
    background: var(--color-accent);
    color: var(--color-on-accent);
    display: grid;
    place-items: center;
  }

  .confirm:active {
    background: var(--color-accent-strong);
  }

  .small {
    min-height: 36px;
    padding: 0 var(--space-2);
  }

  .capture {
    font-size: var(--text-xs);
    color: var(--color-text-3);
    overflow-wrap: anywhere;
  }

  .capture.error,
  .capture.needs-file {
    color: var(--color-danger);
  }
</style>
