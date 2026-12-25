import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { FgItemRow, MyRecentEntry } from './fgData';
import { EntryReviewItem, type OnFix } from './ShiftPanel';

// "Your entries, last 5 hours" (owner 2026-12-25): this account's own entries that the running-shift
// list doesn't show (a late "My shift", a "Next shift" or an off-shift entry), with the same Fix.
// No names. Hidden when there are none.

export function RecentEntries({
  entries,
  currentShiftId,
  items,
  nameOf,
  onFix,
  showFixUntil,
}: {
  entries: MyRecentEntry[] | undefined;
  currentShiftId: string | null;
  items: Map<string, FgItemRow>;
  nameOf: (item: FgItemRow | undefined) => string;
  onFix: OnFix;
  /** Managers: say until when they can fix it (the owner always can). */
  showFixUntil: boolean;
}) {
  const { t, i18n } = useTranslation();
  const ids = useId();
  const time = new Intl.DateTimeFormat(i18n.language, { hour: 'numeric', minute: '2-digit' });
  const others = (entries ?? []).filter(
    (e) => !currentShiftId || e.shift_instance_id !== currentShiftId,
  );
  if (others.length === 0) return null;
  return (
    <section className="fg-shift card" aria-labelledby={`${ids}-t`}>
      <h2 id={`${ids}-t`}>{t('finished_goods.recentTitle')}</h2>
      <p className="hint">{t('finished_goods.recentHint')}</p>
      <ul className="fg-review">
        {others.map((e) => (
          <EntryReviewItem
            key={e.id}
            entry={e}
            item={items.get(e.item_type_id)}
            nameOf={nameOf}
            onFix={onFix}
            extra={
              showFixUntil
                ? t('finished_goods.canFixUntil', { time: time.format(new Date(e.fix_until)) })
                : undefined
            }
          />
        ))}
      </ul>
    </section>
  );
}
