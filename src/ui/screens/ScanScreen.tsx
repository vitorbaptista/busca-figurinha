import type {
  CollectionStore,
  MatchResult,
  ScanOutcome,
  ScanSession,
  SettingsStore,
} from '../../types';
import { pt } from '../../i18n/pt';
import { radarFriendNames } from '../../domain/friendMatch';
import type { FriendListsStore } from '../../state/friendLists';
import { Verdict, type VerdictState } from '../components/Verdict';
import type { ScanResultItem } from '../components/MultiResult';
import { LiveScanScreen, type LiveScanUpdate } from '../components/LiveScanScreen';

interface ScanScreenProps {
  session: ScanSession;
  collection: CollectionStore;
  /** The user's tradeable spares — to flag (radar) when a scanned spare serves a saved friend. */
  repeats: CollectionStore;
  /** Saved friend lists — radar source for the "📌 serve pro {nome}" verdict ribbon. */
  friendLists: FriendListsStore;
  /** Wishlist store — the "Preciso" destination when importing a list from the scan sheet. */
  wants: CollectionStore;
  settings: SettingsStore;
  onPersist: () => void;
  onFinish: () => void;
  /** Navigate to the Coleção screen (after a "Tenho" import finishes). */
  onGoToCollection: () => void;
}

// Opt-in debug readout (open with ?debug): shows raw OCR text + matched codes and
// makes tapping the camera trigger an immediate capture. No effect without the flag.
const DEBUG = typeof location !== 'undefined' && new URLSearchParams(location.search).has('debug');
// Recording mode (?record), independent of ?debug: every frame the scanner reads is saved to the
// dev server (./captures) in sequence, so a real scanning session can be replayed/benchmarked
// offline. Off unless explicitly requested — debug must never silently record.
const RECORD = typeof location !== 'undefined' && new URLSearchParams(location.search).has('record');

export function ScanScreen({
  session,
  collection,
  repeats,
  friendLists,
  wants,
  settings,
  onPersist,
  onFinish,
  onGoToCollection,
}: ScanScreenProps) {
  const radarServesFor = (code: string): string[] => {
    const friends = friendLists.active();
    if (friends.length === 0) return [];
    const myRepeatCodes = new Set([...repeats.codes()].filter((c) => collection.has(c)));
    return radarFriendNames(code, myRepeatCodes, friends);
  };

  const processMatches = (matches: MatchResult[], key: number): LiveScanUpdate<VerdictState> => {
    const alreadyInSession = new Set(session.records().map((r) => r.code));
    const items: ScanResultItem[] = [];
    const seen = new Set<string>();
    let newNeeded = 0;
    let newOwned = 0;

    for (const match of matches) {
      if (!match.entry || seen.has(match.entry.code)) continue;
      seen.add(match.entry.code);
      const owned = collection.has(match.entry.code);
      items.push({
        code: match.entry.code,
        display: match.entry.display,
        teamName: match.entry.teamName,
        outcome: owned ? 'owned' : 'needed',
      });
      if (!alreadyInSession.has(match.entry.code)) {
        session.add(match, owned);
        if (owned) newOwned++;
        else newNeeded++;
      }
    }

    if (items.length === 0) {
      return {
        items: [],
        verdict: { outcome: 'unknown', code: '', display: '', teamName: '', key },
        announce: pt.scan.tryAgain,
      };
    }

    onPersist();

    const serves = items.length === 1 ? radarServesFor(items[0].code) : [];
    const announce =
      items
        .map((it) => `${it.outcome === 'owned' ? pt.scan.owned : pt.scan.needed}: ${it.display}`)
        .join('. ') + (serves.length > 0 ? `. ${pt.scan.radarServes(serves)}` : '');
    const verdict =
      items.length === 1
        ? {
            outcome: items[0].outcome,
            code: items[0].code,
            display: items[0].display,
            teamName: items[0].teamName,
            serves,
            key,
          }
        : null;
    const feedback: ScanOutcome = items.some((it) => it.outcome === 'needed') ? 'needed' : 'owned';

    return {
      items,
      verdict,
      announce,
      counterDelta: { neededCount: newNeeded, repeatedCount: newOwned },
      recent: items.map((it) => ({
        outcome: it.outcome,
        code: it.code,
        label: it.display,
      })),
      feedback,
    };
  };

  const discardCode = (code: string) => {
    const removed = session.removeByCode(code);
    if (removed) onPersist();
    return removed;
  };

  return (
    <LiveScanScreen
      pageTitle={pt.scan.pageTitle}
      pageSubtitle={pt.scan.pageSubtitle}
      holdStillText={pt.scan.holdStill}
      settings={settings}
      cameraSetting="camera"
      canFinish={() => !session.isEmpty()}
      onFinish={onFinish}
      processMatches={processMatches}
      onDiscardCode={discardCode}
      onRemoveRecent={discardCode}
      renderVerdict={(state, actions) => (
        <Verdict
          state={state}
          onManual={actions.openManual}
          onWrong={() => actions.discardRead(state.code, state.outcome)}
        />
      )}
      importProps={{ collection, repeats, wants, onGoToCollection }}
      debug={DEBUG}
      record={RECORD}
    />
  );
}
