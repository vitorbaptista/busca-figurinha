import { useState } from 'preact/hooks';
import type { CollectionStore, MatchResult, ScanOutcome, SettingsStore } from '../../types';
import { checklist } from '../../data/checklist';
import { pt } from '../../i18n/pt';
import { friendsNeeding, huntVerdict } from '../../domain/friendMatch';
import type { FriendListsStore } from '../../state/friendLists';
import type { PileSession } from '../../domain/pileSession';
import { ConferirVerdict, type ConferirVerdictState } from '../components/ConferirVerdict';
import { FriendImportSheet } from '../components/FriendImportSheet';
import { LiveScanScreen, type LiveScanUpdate } from '../components/LiveScanScreen';
import type { MultiResultText, ScanResultItem } from '../components/MultiResult';

interface ConferirScreenProps {
  /** Read-only: PRECISO/JÁ TENHO comes from collection.has(code). Never written here (only the
   *  finish step writes). */
  collection: CollectionStore;
  /** Read-only: friends a scanned sticker serves (friendsNeeding, NOT spare-gated — it's THEIR sticker). */
  friendLists: FriendListsStore;
  settings: SettingsStore;
  /** The lifted pile accumulator; live reads (and "Importar a lista do amigo") are recorded here, the
   *  finish step reads it. */
  pileSession: PileSession;
  /** "Terminar" → build the report + route to the finish step (owned by app.tsx). */
  onFinish: () => void;
}

const conferirMultiText: MultiResultText = {
  title: pt.scan.multiTitle,
  neededSummary: (n) => (n === 1 ? '1 pra pegar' : `${n} pra pegar`),
  noneNeeded: 'nada pra pegar',
  neededTag: 'pega',
  ownedTag: 'deixa',
};

/**
 * "Conferir figurinhas" — show the OTHER person's stickers to the camera while trading. Per read:
 * PEGA! (você precisa) / PEGA PRO {amigo} / JÁ TENHO (pode deixar). The shared live scanner owns the
 * chrome; this screen owns the trade semantics, friend-pile imports and the finish step.
 */
export function ConferirScreen({
  collection,
  friendLists,
  settings,
  pileSession,
  onFinish,
}: ConferirScreenProps) {
  const [showImport, setShowImport] = useState(false);
  const [importAnnounce, setImportAnnounce] = useState('');
  const [, bumpTally] = useState(0);

  const pileCounters = () => {
    const mineCount = pileSession.takenForMe().length;
    return {
      neededCount: mineCount,
      repeatedCount: pileSession.wholePile().length - mineCount,
    };
  };

  const processMatches = (
    matches: MatchResult[],
    key: number,
  ): LiveScanUpdate<ConferirVerdictState> => {
    setImportAnnounce('');
    const items: ScanResultItem[] = [];
    const verdicts: ConferirVerdictState[] = [];
    const recent: LiveScanUpdate<ConferirVerdictState>['recent'] = [];
    const seen = new Set<string>();
    let added = 0;

    for (const match of matches) {
      const entry = match.entry;
      if (!entry || seen.has(entry.code)) continue;
      seen.add(entry.code);

      const owned = collection.has(entry.code);
      const friendNames = friendsNeeding(entry.code, friendLists.active());
      const v = huntVerdict({ owned, friendNames });
      const outcome: ScanResultItem['outcome'] = v.take ? 'needed' : 'owned';

      items.push({
        code: entry.code,
        display: entry.display,
        teamName: entry.teamName,
        outcome,
      });
      verdicts.push({
        kind: v.kind,
        display: entry.display,
        teamName: entry.teamName,
        forFriends: v.forFriends,
        key,
      });
      recent.push({
        outcome,
        code: entry.code,
        label: entry.display,
        tag: v.take ? pt.conferir.takeWord.replace('!', '') : pt.conferir.skipWord,
        counterKey: v.kind === 'take-mine' ? 'neededCount' : 'repeatedCount',
      });

      if (pileSession.add(entry, v.kind)) added++;
    }

    if (added > 0) bumpTally((n) => n + 1);

    if (items.length === 0) {
      return {
        items: [],
        verdict: { kind: 'unknown', display: '', teamName: '', forFriends: [], key },
        announce: pt.scan.tryAgain,
      };
    }

    const announce = verdicts
      .map((v) => {
        const who =
          v.kind === 'take-mine'
            ? pt.conferir.takeWord + ' ' + pt.conferir.takeMineSub
            : v.kind === 'take-friends'
              ? pt.conferir.takeWord + ' ' + pt.scan.radarServes(v.forFriends)
              : pt.conferir.skipWord + ' ' + pt.conferir.skipSub;
        return `${v.display}: ${who}`;
      })
      .join('. ');
    const feedback: ScanOutcome = items.some((it) => it.outcome === 'needed') ? 'needed' : 'owned';

    return {
      items,
      verdict: verdicts.length === 1 ? verdicts[0] : null,
      announce,
      recent,
      feedback,
    };
  };

  const handleImport = (codes: string[]) => {
    let added = 0;
    for (const code of codes) {
      const entry = checklist.byCode.get(code);
      if (!entry) continue;
      const owned = collection.has(entry.code);
      const friendNames = friendsNeeding(entry.code, friendLists.active());
      const v = huntVerdict({ owned, friendNames });
      if (pileSession.add(entry, v.kind)) added += 1;
    }
    if (added > 0) bumpTally((n) => n + 1);
    setShowImport(false);
    setImportAnnounce(added > 0 ? pt.friendImport.loaded(added) : pt.friendImport.allKnown);
  };

  return (
    <>
      <LiveScanScreen
        rootClass="conferir-screen"
        pageTitle={pt.conferir.pageTitle}
        pageSubtitle={pt.conferir.pageSubtitle}
        holdStillText={pt.conferir.holdStill}
        settings={settings}
        cameraSetting="conferirCamera"
        canFinish={() => pileSession.wholePile().length > 0}
        onFinish={onFinish}
        processMatches={processMatches}
        counters={pileCounters()}
        externalAnnounce={importAnnounce || undefined}
        onRemoveRecent={(code) => {
          const removed = pileSession.removeByCode(code);
          if (removed) bumpTally((n) => n + 1);
          return removed;
        }}
        renderVerdict={(state, actions) => (
          <ConferirVerdict state={state} onManual={actions.openManual} />
        )}
        renderManualExtra={({ closeManual }) => (
          <button
            class="manual-import"
            type="button"
            onClick={() => {
              closeManual();
              setShowImport(true);
            }}
          >
            📋 {pt.collection.importCta}
          </button>
        )}
        multiText={conferirMultiText}
      />
      {showImport && <FriendImportSheet onClose={() => setShowImport(false)} onLoad={handleImport} />}
    </>
  );
}
