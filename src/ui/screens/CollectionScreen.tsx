import { useEffect, useMemo, useState } from 'preact/hooks';
import type { CollectionStore, TeamGroup } from '../../types';
import { checklist } from '../../data/checklist';
import { matchSpokenTeamCode } from '../../domain/speechCode';
import { pt } from '../../i18n/pt';
import { useStickyOffset, useStore } from '../hooks';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';
import { ProgressBar } from '../components/ProgressBar';
import { AlbumGrid } from '../components/AlbumGrid';
import { ImportSheet } from '../components/ImportSheet';

interface CollectionScreenProps {
  collection: CollectionStore;
  /** Spares store — an import clears stale repeat markers for re-owned codes (0-FP). */
  repeats: CollectionStore;
  /** Wishlist store — the "Preciso" destination of a pasted import. */
  wants: CollectionStore;
}

export function CollectionScreen({ collection, repeats, wants }: CollectionScreenProps) {
  useStore(collection);

  const [query, setQuery] = useState('');
  const [importing, setImporting] = useState(false);

  const owned = collection.codes();
  const total = checklist.total;
  const pct = total === 0 ? 0 : Math.round((owned.size / total) * 100);

  const acceptedCodes = useMemo(() => new Set(checklist.teams.map((team) => team.teamCode)), []);
  const teams = useMemo(() => filterTeams(checklist.teams, query), [query]);

  // Measure the pinned header so the "Grupo X" labels can pin flush below it as you scroll.
  const headerRef = useStickyOffset();
  const speech = useSpeechRecognition({
    lang: 'pt-BR',
    continuous: true,
    interimResults: false,
    maxAlternatives: 5,
    onResult: (result) => {
      if (!result.isFinal) return;
      const code = matchSpokenTeamCode(
        result.alternatives.map((alternative) => alternative.transcript),
        acceptedCodes,
      );
      if (!code) return;
      setQuery(code);
      window.requestAnimationFrame(() => headerRef.current?.scrollIntoView({ block: 'start' }));
    },
  });
  const {
    status: speechStatus,
    error: speechError,
    start: startSpeech,
    stop: stopSpeech,
  } = speech;

  useEffect(() => {
    if (importing) stopSpeech();
  }, [importing, stopSpeech]);

  const voiceUnavailable = speechStatus === 'unsupported';
  const voiceListening = speechStatus === 'starting' || speechStatus === 'listening';
  const voiceLabel = voiceUnavailable
    ? pt.voice.unavailable
    : voiceListening
      ? pt.voice.stop
      : pt.voice.listen;
  const voiceMessage =
    speechStatus === 'error'
      ? speechError === 'not-allowed' || speechError === 'service-not-allowed'
        ? pt.voice.blocked
        : pt.voice.error
      : speechStatus === 'listening'
        ? pt.voice.listening
        : speechStatus === 'starting'
          ? pt.voice.starting
          : voiceUnavailable
            ? pt.voice.unavailable
            : '';
  const toggleVoice = () => {
    if (voiceUnavailable) return;
    if (voiceListening) {
      stopSpeech();
    } else {
      startSpeech();
    }
  };

  return (
    <div class="screen collection-screen">
      <header class="collection-header" ref={headerRef}>
        <div class="collection-progress-row">
          <h1>{pt.collection.title}</h1>
          <div class="collection-head-right">
            <button
              class="collection-import"
              onClick={() => setImporting(true)}
              aria-label={pt.collection.importCta}
            >
              📋 <span class="collection-import-label">{pt.collection.importCta}</span>
            </button>
            <span class="collection-count">{pt.collection.progress(owned.size, total)}</span>
          </div>
        </div>
        <ProgressBar value={total === 0 ? 0 : owned.size / total} />
        <div class="collection-percent">
          {owned.size >= total ? pt.collection.complete : `${pct}%`}
        </div>
        <div class="collection-search-row">
          <input
            class="search-input"
            type="search"
            placeholder={pt.collection.searchPlaceholder}
            value={query}
            onInput={(e) => setQuery((e.currentTarget as HTMLInputElement).value)}
          />
          <button
            class={`voice-search-button ${voiceListening ? 'voice-search-button-on' : ''}`}
            type="button"
            onClick={toggleVoice}
            disabled={voiceUnavailable}
            aria-label={voiceLabel}
            title={voiceLabel}
            aria-pressed={voiceListening}
          >
            🎙
          </button>
        </div>
        <p class="sr-only" role="status" aria-live="polite">
          {voiceMessage}
        </p>
      </header>

      {teams.length === 0 ? (
        <p class="collection-empty">{pt.collection.noResults}</p>
      ) : (
        // Every team stays expanded — no accordion — so you tick stickers off straight down the list.
        <AlbumGrid
          teams={teams}
          isOn={(code) => owned.has(code)}
          onToggle={(code) => collection.toggle(code)}
          onClass="chip-owned"
          ariaLabel={(e, on) => `${e.display} ${on ? 'na coleção' : 'falta'}`}
          teamCount={(n, total) => pt.collection.teamProgress(n, total)}
          isTeamComplete={(n, total) => n === total}
        />
      )}

      {importing && (
        <ImportSheet
          collection={collection}
          repeats={repeats}
          wants={wants}
          onClose={() => setImporting(false)}
        />
      )}
    </div>
  );
}

/** Filter teams by team name or by code/display of any entry. */
export function filterTeams(teams: TeamGroup[], query: string): TeamGroup[] {
  const q = normalizeSearchText(query);
  const qCode = normalizeCodeSearch(query);
  if (!q && !qCode) return teams;

  return teams.filter((team) => {
    if (normalizeSearchText(team.teamName).includes(q) || team.teamCode.includes(qCode)) {
      return true;
    }
    return team.entries.some(
      (e) => e.code.includes(qCode) || normalizeSearchText(e.display).includes(q),
    );
  });
}

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}

function normalizeCodeSearch(value: string): string {
  return normalizeSearchText(value).replace(/\s+/g, '');
}
