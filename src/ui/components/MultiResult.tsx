import { pt } from '../../i18n/pt';

export interface ScanResultItem {
  code: string;
  display: string;
  teamName: string;
  outcome: 'needed' | 'owned';
}

export interface MultiResultText {
  title: (n: number) => string;
  neededSummary: (n: number) => string;
  noneNeeded: string;
  neededTag: string;
  ownedTag: string;
}

export const scanMultiText: MultiResultText = {
  title: pt.scan.multiTitle,
  neededSummary: pt.scan.multiNeeded,
  noneNeeded: pt.scan.multiNoneNeeded,
  neededTag: pt.scan.keep,
  ownedTag: pt.scan.have,
};

/**
 * Result panel shown when several sticker backs are recognized in one capture.
 * Each row is glanceable on its own (icon + colour + word), so a kid sorting a
 * pile can see at once which to keep. The single-sticker case uses the verdict card.
 */
export function MultiResult({ items, text = scanMultiText }: { items: ScanResultItem[]; text?: MultiResultText }) {
  const needed = items.filter((i) => i.outcome === 'needed').length;

  return (
    <div class="multi-result" role="status">
      <div class="multi-head">
        <span class="multi-count">{items.length}</span>
        <span>{text.title(items.length)}</span>
        <span class="multi-sub">
          {needed > 0 ? text.neededSummary(needed) : text.noneNeeded}
        </span>
      </div>

      <ul class="multi-list">
        {items.map((it) => (
          <li key={it.code} class={`multi-row multi-${it.outcome}`}>
            <span class="multi-mark" aria-hidden="true">
              {it.outcome === 'needed' ? '✅' : '🔁'}
            </span>
            <span class="multi-code">{it.display}</span>
            <span class="multi-team">{it.teamName}</span>
            <span class="multi-tag">{it.outcome === 'needed' ? text.neededTag : text.ownedTag}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
