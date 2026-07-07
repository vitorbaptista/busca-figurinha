import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { CollectionStore, MatchResult, ScanOutcome, SettingsStore } from '../../types';
import { pt } from '../../i18n/pt';
import { useScanner } from '../hooks/useScanner';
import { ImportSheet } from './ImportSheet';
import { MultiResult, type MultiResultText, type ScanResultItem } from './MultiResult';
import { ScanShell } from './ScanShell';

type CounterKey = 'neededCount' | 'repeatedCount';
const recentRemoveMs = 180;

export interface LiveScanCounters {
  neededCount: number;
  repeatedCount: number;
}

export interface RecentScanItem {
  id: number;
  outcome: ScanOutcome;
  code: string;
  label: string;
  tag?: string;
  counterKey?: CounterKey;
  removing?: boolean;
}

type RecentScanUpdate = Omit<RecentScanItem, 'id' | 'removing'>;

export interface LiveScanUpdate<VerdictState> {
  verdict: VerdictState | null;
  items: ScanResultItem[];
  announce: string;
  counterDelta?: Partial<Record<CounterKey, number>>;
  recent?: RecentScanUpdate[];
  feedback?: ScanOutcome;
}

export interface LiveScanImportProps {
  collection: CollectionStore;
  repeats: CollectionStore;
  wants: CollectionStore;
  onGoToCollection: () => void;
}

export interface LiveScanScreenProps<VerdictState> {
  pageTitle: string;
  pageSubtitle: string;
  holdStillText: string;
  settings: SettingsStore;
  cameraSetting: 'camera' | 'conferirCamera';
  onFinish: () => void;
  canFinish: () => boolean;
  processMatches: (matches: MatchResult[], key: number) => LiveScanUpdate<VerdictState>;
  renderVerdict: (
    state: VerdictState,
    actions: { openManual: () => void; discardRead: (code: string, outcome: ScanOutcome) => void },
  ) => ComponentChildren;
  importProps?: LiveScanImportProps;
  counters?: LiveScanCounters;
  externalAnnounce?: string;
  rootClass?: string;
  debug?: boolean;
  record?: boolean;
  topLabels?: { needed: string; repeated: string };
  recentCaption?: string;
  multiText?: MultiResultText;
  onDiscardCode?: (code: string) => boolean;
  renderManualExtra?: (actions: { closeManual: () => void }) => ComponentChildren;
  onRemoveRecent?: (code: string, outcome: ScanOutcome) => boolean;
}

const defaultCounters: LiveScanCounters = { neededCount: 0, repeatedCount: 0 };

/**
 * Shared live scanner screen: camera chrome, counters, recent strip, multi-read panel, manual entry,
 * import sheet, sound and haptics. The owning screen supplies only the result semantics.
 */
export function LiveScanScreen<VerdictState>({
  pageTitle,
  pageSubtitle,
  holdStillText,
  settings,
  cameraSetting,
  onFinish,
  canFinish,
  processMatches,
  renderVerdict,
  importProps,
  counters: controlledCounters,
  externalAnnounce,
  rootClass,
  debug = false,
  record = false,
  topLabels = { needed: pt.scan.counters.new, repeated: pt.scan.counters.repeated },
  recentCaption = pt.scan.recentCap,
  multiText,
  onDiscardCode,
  renderManualExtra,
  onRemoveRecent,
}: LiveScanScreenProps<VerdictState>) {
  const multiTimerRef = useRef<number | undefined>(undefined);
  const recentRemoveTimersRef = useRef<number[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const flashCounter = useRef(0);

  const [verdict, setVerdict] = useState<VerdictState | null>(null);
  const [multi, setMulti] = useState<ScanResultItem[] | null>(null);
  const [announce, setAnnounce] = useState('');
  const [counters, setCounters] = useState<LiveScanCounters>(defaultCounters);
  const [recent, setRecent] = useState<RecentScanItem[]>([]);
  const [showManual, setShowManual] = useState(false);
  const [showImport, setShowImport] = useState(false);

  const showMulti = (items: ScanResultItem[]) => {
    setMulti(items);
    window.clearTimeout(multiTimerRef.current);
    const ms = Math.min(5000, 1600 + items.length * 500);
    multiTimerRef.current = window.setTimeout(() => setMulti(null), ms);
  };

  const clearMulti = () => {
    window.clearTimeout(multiTimerRef.current);
    setMulti(null);
  };

  const removeDelay = () =>
    window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ? 0 : recentRemoveMs;

  const counterKeyFor = (item: RecentScanItem): CounterKey | null => {
    if (item.counterKey) return item.counterKey;
    if (item.outcome === 'needed') return 'neededCount';
    if (item.outcome === 'owned') return 'repeatedCount';
    return null;
  };

  const haptic = (outcome: ScanOutcome) => {
    try {
      navigator.vibrate?.(outcome === 'needed' ? [28, 45, 28] : 22);
    } catch {
      /* vibration unsupported */
    }
  };

  const beep = (outcome: ScanOutcome) => {
    if (!settings.get().sound) return;
    try {
      let ctx = audioCtxRef.current;
      if (!ctx) {
        ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
        audioCtxRef.current = ctx;
      }
      if (ctx.state === 'suspended') void ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = outcome === 'needed' ? 880 : 330;
      gain.gain.value = 0.06;
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.12);
    } catch {
      /* audio is best-effort */
    }
  };

  const handleMatches = (matches: MatchResult[]) => {
    flashCounter.current += 1;
    const key = flashCounter.current;
    const zwsp = '​'.repeat(key % 2);
    const update = processMatches(matches, key);

    setAnnounce(update.announce + zwsp);
    setCounters((c) => ({
      neededCount: c.neededCount + (update.counterDelta?.neededCount ?? 0),
      repeatedCount: c.repeatedCount + (update.counterDelta?.repeatedCount ?? 0),
    }));
    const recentUpdate = update.recent;
    if (recentUpdate && recentUpdate.length > 0) {
      setRecent((r) =>
        [
          ...recentUpdate.map((it, i) => ({ ...it, id: key * 100 + i })),
          ...r,
        ].slice(0, 12),
      );
    }

    if (update.items.length > 1) {
      setVerdict(null);
      showMulti(update.items);
    } else {
      clearMulti();
      setVerdict(update.verdict);
    }

    if (update.feedback) {
      beep(update.feedback);
      haptic(update.feedback);
    }
  };

  const scanner = useScanner({
    onMatches: handleMatches,
    settings,
    cameraSetting,
    debug,
    record,
  });

  useEffect(() => {
    return () => {
      window.clearTimeout(multiTimerRef.current);
      for (const timer of recentRemoveTimersRef.current) window.clearTimeout(timer);
      audioCtxRef.current?.close().catch(() => {});
    };
  }, []);

  const openManual = () => setShowManual(true);
  const discardRead = (code: string, outcome: ScanOutcome) => {
    if (!code) return;
    const removed = onDiscardCode?.(code) ?? false;
    if (removed) {
      setCounters((c) => ({
        neededCount: Math.max(0, c.neededCount - (outcome === 'needed' ? 1 : 0)),
        repeatedCount: Math.max(0, c.repeatedCount - (outcome === 'owned' ? 1 : 0)),
      }));
    }
    setRecent((r) => r.filter((x) => x.code !== code));
    clearMulti();
    setVerdict(null);
    setAnnounce(pt.scan.discarded);
    setShowManual(true);
  };

  const removeRecent = (item: RecentScanItem) => {
    if (item.removing) return;

    const removed = onRemoveRecent?.(item.code, item.outcome) ?? false;
    const counterKey = counterKeyFor(item);

    setRecent((r) => r.map((x) => (x.code === item.code ? { ...x, removing: true } : x)));
    if (removed && counterKey && !controlledCounters) {
      setCounters((c) => ({
        ...c,
        [counterKey]: Math.max(0, c[counterKey] - 1),
      }));
    }
    flashCounter.current += 1;
    setAnnounce(pt.scan.removed + '​'.repeat(flashCounter.current % 2));

    const timer = window.setTimeout(() => {
      setRecent((r) => r.filter((x) => x.code !== item.code));
      recentRemoveTimersRef.current = recentRemoveTimersRef.current.filter((t) => t !== timer);
    }, removeDelay());
    recentRemoveTimersRef.current.push(timer);
  };

  const displayedCounters = controlledCounters ?? counters;

  return (
    <>
      <ScanShell
        rootClass={rootClass}
        pageTitle={pageTitle}
        pageSubtitle={pageSubtitle}
        announce={externalAnnounce ?? announce}
        holdStillText={holdStillText}
        cameraState={scanner.cameraState}
        ocrReady={scanner.ocrReady}
        ocrFailed={scanner.ocrFailed}
        ocrProgress={scanner.ocrProgress}
        reading={scanner.reading}
        hideHint={!!verdict || !!multi}
        facing={scanner.facing}
        videoLayerRef={scanner.videoLayerRef}
        onFlip={scanner.flipCamera}
        onRetry={scanner.retryCamera}
        manualOpen={showManual}
        setManualOpen={setShowManual}
        onManualSubmit={(v) => scanner.submitManualCode(v)}
        onCamClick={debug ? scanner.captureNow : undefined}
        debugBeat={debug ? scanner.debug.beat : undefined}
        debugText={debug ? scanner.debug.text : undefined}
        recCount={scanner.debug.recCount}
        recording={record}
        topLeft={
          <div class="counters">
            <div class="chip-count">
              <b>{displayedCounters.neededCount}</b>
              <span>{topLabels.needed}</span>
            </div>
            <div class="chip-count dup">
              <b>{displayedCounters.repeatedCount}</b>
              <span>{topLabels.repeated}</span>
            </div>
          </div>
        }
        finishAction={
          canFinish() && (
            <button class="finish-pill" onClick={onFinish}>
              {pt.scan.finish}
            </button>
          )
        }
        overlay={multi && <MultiResult items={multi} text={multiText} />}
        bottom={
          <>
            {recent.length > 0 && (
              <>
                <div class="recent-cap">{recentCaption}</div>
                <div class="recent" aria-label={pt.scan.recent}>
                  {recent.slice(0, 3).map((r) => (
                    <div key={r.id} class={r.removing ? 'rd removing' : 'rd'}>
                      <div class="rd-copy">
                        <div class="rc">{r.label}</div>
                        <div class={r.outcome === 'owned' ? 'rs rep' : 'rs nova'}>
                          {r.tag ?? (r.outcome === 'owned' ? pt.scan.recentRep : pt.scan.recentNew)}
                        </div>
                      </div>
                      {onRemoveRecent && (
                        <button
                          class="rd-remove"
                          type="button"
                          aria-label={pt.scan.removeRecent(r.label)}
                          title={pt.scan.removeRecent(r.label)}
                          onClick={(e) => {
                            e.stopPropagation();
                            removeRecent(r);
                          }}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}
            {verdict && !multi && renderVerdict(verdict, { openManual, discardRead })}
          </>
        }
        manualExtra={
          renderManualExtra ? (
            renderManualExtra({ closeManual: () => setShowManual(false) })
          ) : importProps ? (
            <button
              class="manual-import"
              type="button"
              onClick={() => {
                setShowManual(false);
                setShowImport(true);
              }}
            >
              📋 {pt.collection.importCta}
            </button>
          ) : undefined
        }
      />
      {showImport && importProps && (
        <ImportSheet
          collection={importProps.collection}
          repeats={importProps.repeats}
          wants={importProps.wants}
          onClose={() => setShowImport(false)}
          onSeeCollection={() => {
            setShowImport(false);
            importProps.onGoToCollection();
          }}
        />
      )}
    </>
  );
}
