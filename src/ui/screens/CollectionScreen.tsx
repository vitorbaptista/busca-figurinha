import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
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
  const [voiceNotice, setVoiceNotice] = useState('');

  const owned = collection.codes();
  const total = checklist.total;
  const pct = total === 0 ? 0 : Math.round((owned.size / total) * 100);

  const voiceDebug = useMemo(() => new URLSearchParams(window.location.search).has('voiceDebug'), []);
  const acceptedCodes = useMemo(() => new Set(checklist.teams.map((team) => team.teamCode)), []);
  const teams = useMemo(() => filterTeams(checklist.teams, query), [query]);

  // Measure the pinned header so the "Grupo X" labels can pin flush below it as you scroll.
  const headerRef = useStickyOffset();
  const voiceSessionRef = useRef<VoiceSession | null>(null);
  const stopSpeechRef = useRef<(() => void) | null>(null);
  const speech = useSpeechRecognition({
    lang: 'pt-BR',
    continuous: false,
    interimResults: false,
    maxAlternatives: 5,
    restartOnEnd: false,
    onStart: () => logVoiceDebug(voiceDebug, 'browser-start', voiceSessionRef.current),
    onEnd: () => logVoiceDebug(voiceDebug, 'browser-end', voiceSessionRef.current),
    onError: (error) => {
      stopVoiceTimeout(voiceSessionRef.current);
      logVoiceDebug(voiceDebug, 'browser-error', voiceSessionRef.current, { error });
    },
    onResult: (result) => {
      if (!result.isFinal) return;
      const alternatives = result.alternatives.map((alternative) => alternative.transcript);
      const code = matchSpokenTeamCode(
        alternatives,
        acceptedCodes,
      );
      logVoiceDebug(voiceDebug, 'result', voiceSessionRef.current, { alternatives, code });
      if (!code) {
        setVoiceNotice(pt.voice.notUnderstood);
        stopVoiceTimeout(voiceSessionRef.current);
        stopSpeechRef.current?.();
        return;
      }
      setQuery(code);
      setVoiceNotice(pt.voice.found(code));
      stopVoiceTimeout(voiceSessionRef.current);
      stopSpeechRef.current?.();
      window.requestAnimationFrame(() => {
        headerRef.current?.scrollIntoView({ block: 'start' });
        logVoiceDebug(voiceDebug, 'paint-after-query', voiceSessionRef.current, { code });
      });
    },
  });
  const {
    status: speechStatus,
    error: speechError,
    start: startSpeech,
    stop: stopSpeech,
  } = speech;
  stopSpeechRef.current = stopSpeech;

  useEffect(() => {
    if (!importing) return;
    stopVoiceTimeout(voiceSessionRef.current);
    stopSpeech();
  }, [importing, stopSpeech]);

  useEffect(
    () => () => {
      stopVoiceTimeout(voiceSessionRef.current);
    },
    [],
  );

  const voiceUnavailable = speechStatus === 'unsupported';
  const voiceListening = speechStatus === 'starting' || speechStatus === 'listening';
  const voiceLabel = voiceUnavailable
    ? pt.voice.unavailable
    : voiceListening
      ? pt.voice.stop
      : pt.voice.listen;
  const voiceStatusMessage =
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
  const voiceMessage = voiceStatusMessage || voiceNotice;
  const toggleVoice = () => {
    if (voiceUnavailable) return;
    if (voiceListening) {
      logVoiceDebug(voiceDebug, 'manual-stop', voiceSessionRef.current);
      stopVoiceTimeout(voiceSessionRef.current);
      stopSpeech();
    } else {
      const session: VoiceSession = {
        startedAt: performance.now(),
        timeout: window.setTimeout(() => {
          session.timeout = null;
          logVoiceDebug(voiceDebug, 'timeout', session);
          setVoiceNotice(pt.voice.notUnderstood);
          stopSpeechRef.current?.();
        }, 4500),
      };
      voiceSessionRef.current = session;
      setVoiceNotice('');
      logVoiceDebug(voiceDebug, 'tap-start', session);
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

interface VoiceSession {
  startedAt: number;
  timeout: number | null;
}

function stopVoiceTimeout(session: VoiceSession | null): void {
  if (!session?.timeout) return;
  window.clearTimeout(session.timeout);
  session.timeout = null;
}

function logVoiceDebug(
  enabled: boolean,
  event: string,
  session: VoiceSession | null,
  details: Record<string, unknown> = {},
): void {
  if (!enabled) return;
  const elapsedMs = session ? Math.round(performance.now() - session.startedAt) : null;
  performance.mark(`voice:${event}`);
  console.info('[voiceDebug]', { event, elapsedMs, ...details });
}
