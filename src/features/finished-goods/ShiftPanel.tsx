import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { IconWarning } from '../washroom/Icons';
import { shiftTotals } from './fgMath';
import type { CurrentShift, FgEntry, FgItemRow } from './fgData';
import { fixActions, type FixAction, type FixReason } from './fixFlow';
import { useCountText } from './useCountText';

// This shift's running totals per item (E2) and the end-of-shift review list with Fix (E4: a reason,
// then the action that reason needs; see fixFlow.ts). Totals are per item and shift only: no names,
// nothing per person (owner 2026-11-04). Voided entries stay listed, marked, and leave the totals.

export const VOID_REASONS = [
  'wrongCount',
  'wrongItem',
  'twice',
  'other',
] as const satisfies readonly FixReason[];

/** Fix one entry: `remove` voids it now; `reenter` / `pickItem` void it only after the new one saves. */
export type OnFix = (entry: FgEntry, reason: string, action: FixAction) => Promise<boolean>;

export interface ShiftPanelProps {
  shift: CurrentShift | null | undefined;
  entries: FgEntry[] | undefined;
  loading: boolean;
  /** The shift or its entries could not be read. */
  error: boolean;
  items: Map<string, FgItemRow>;
  nameOf: (item: FgItemRow | undefined) => string;
  onFix: OnFix;
}

export function ShiftPanel(p: ShiftPanelProps) {
  const { t, i18n } = useTranslation();
  const nf = new Intl.NumberFormat(i18n.language);
  const time = new Intl.DateTimeFormat(i18n.language, { hour: 'numeric', minute: '2-digit' });
  const [reviewing, setReviewing] = useState(false);
  const countText = useCountText();
  const ids = useId();

  const shiftName = (name: string) =>
    t(`finished_goods.shiftNames.${name.trim().toLowerCase()}`, { defaultValue: name });
  if (p.error) {
    return (
      <section id="fg-shift" className="fg-shift card" aria-labelledby={`${ids}-t`}>
        <h2 id={`${ids}-t`}>{t('finished_goods.shiftTitle')}</h2>
        <p className="notice notice-bad">
          <IconWarning /> {t('finished_goods.shiftError')}
        </p>
      </section>
    );
  }
  if (p.shift === null) {
    return (
      <section id="fg-shift" className="fg-shift card" aria-labelledby={`${ids}-t`}>
        <h2 id={`${ids}-t`}>{t('finished_goods.shiftTitle')}</h2>
        <p className="hint">{t('finished_goods.noShift')}</p>
      </section>
    );
  }
  const totals = shiftTotals(p.entries ?? []);
  const voided = (p.entries ?? []).filter((e) => e.voided_at).length;
  return (
    <section id="fg-shift" className="fg-shift card" aria-labelledby={`${ids}-t`}>
      <h2 id={`${ids}-t`}>
        {p.shift?.name
          ? t('finished_goods.shiftTitleNamed', { name: shiftName(p.shift.name) })
          : t('finished_goods.shiftTitle')}
      </h2>
      {p.shift && (
        <p className="hint">
          {t('finished_goods.shiftWindow', {
            from: time.format(new Date(p.shift.starts_at)),
            to: time.format(new Date(p.shift.ends_at)),
          })}
        </p>
      )}
      {p.loading && <p role="status">{t('common.loading')}</p>}
      {!p.loading && totals.items.length === 0 && (
        <p className="hint">{t('finished_goods.nothingYet')}</p>
      )}
      {totals.items.length > 0 && (
        <>
          <p className="fg-shift-big">
            <span className="mono">{nf.format(totals.pieces)}</span>{' '}
            {t('finished_goods.piecesWord', { count: totals.pieces })}
          </p>
          <ul className="fg-totals">
            {totals.items.map((x) => {
              const item = p.items.get(x.itemId);
              return (
                <li key={x.itemId}>
                  <span className="fg-totals-name">{p.nameOf(item)}</span>
                  <span className="fg-totals-count">
                    {countText(x.packs, x.loose, item?.count_mode === 'unit')}
                  </span>
                  <span className="mono fg-totals-pieces">= {nf.format(x.pieces)}</span>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {(p.entries?.length ?? 0) > 0 && (
        <button
          type="button"
          className="secondary"
          aria-expanded={reviewing}
          onClick={() => setReviewing((v) => !v)}
        >
          {reviewing
            ? t('finished_goods.hideEntries')
            : t('finished_goods.reviewEntries', { count: p.entries?.length ?? 0 })}
        </button>
      )}
      {reviewing && (
        <>
          {voided > 0 && (
            <p className="hint">{t('finished_goods.voidedCount', { count: voided })}</p>
          )}
          <ul className="fg-review">
            {(p.entries ?? []).map((e) => (
              <EntryReviewItem
                key={e.id}
                entry={e}
                item={p.items.get(e.item_type_id)}
                nameOf={p.nameOf}
                onFix={p.onFix}
              />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** One entry in a review list, with Fix. `extra` adds a line (e.g. "Can fix until 03:40"). */
export function EntryReviewItem({
  entry: e,
  item,
  nameOf,
  onFix,
  extra,
}: {
  entry: FgEntry;
  item: FgItemRow | undefined;
  nameOf: (item: FgItemRow | undefined) => string;
  onFix: OnFix;
  extra?: string;
}) {
  const { t, i18n } = useTranslation();
  const nf = new Intl.NumberFormat(i18n.language);
  const time = new Intl.DateTimeFormat(i18n.language, { hour: 'numeric', minute: '2-digit' });
  const countText = useCountText();
  const [fixing, setFixing] = useState(false);
  const isVoid = !!e.voided_at;
  return (
    <li className={isVoid ? 'fg-voided' : undefined}>
      <div className="fg-review-line">
        <span className="mono">{time.format(new Date(e.occurred_at))}</span>
        <strong>{nameOf(item)}</strong>
      </div>
      <div className="fg-review-line">
        <span>{countText(e.packs, e.loose_pieces, item?.count_mode === 'unit')}</span>
        <span className="mono">= {nf.format(e.pieces ?? 0)}</span>
      </div>
      {e.note && <p className="hint">{e.note}</p>}
      {extra && !isVoid && <p className="hint">{extra}</p>}
      {isVoid ? (
        <p className="fg-void-tag">
          <IconWarning /> {t('finished_goods.voidedTag', { reason: e.void_reason ?? '' })}
        </p>
      ) : fixing ? (
        <VoidForm
          onCancel={() => setFixing(false)}
          onFix={async (reason, action) => {
            const ok = await onFix(e, reason, action);
            if (ok) setFixing(false);
          }}
        />
      ) : (
        <button type="button" className="secondary" onClick={() => setFixing(true)}>
          {t('finished_goods.fix')}
        </button>
      )}
    </li>
  );
}

const ACTION_LABEL: Record<FixAction, string> = {
  reenter: 'finished_goods.voidAndReenter',
  pickItem: 'finished_goods.voidAndPick',
  remove: 'finished_goods.voidOnly',
};

/** E4: a reason is required; the reason decides the buttons (fixActions). The first is Enter. */
function VoidForm({
  onFix,
  onCancel,
}: {
  onFix: (reason: string, action: FixAction) => Promise<void>;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const ids = useId();
  const [reason, setReason] = useState<FixReason | ''>('');
  const [other, setOther] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const actions = fixActions(reason);
  // Stored text: the English wording of a preset (data, not UI), or what was typed.
  const text =
    reason === 'other'
      ? other.trim()
      : reason
        ? t(`finished_goods.reasons.${reason}`, { lng: 'en' })
        : '';

  async function go(e: FormEvent | null, action: FixAction | undefined) {
    e?.preventDefault();
    if (!action || !text || [...text].length > 200) {
      setError(true);
      return;
    }
    setBusy(true);
    try {
      await onFix(text, action);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="fg-void-form" onSubmit={(e) => void go(e, actions[0])} noValidate>
      <fieldset>
        <legend>{t('finished_goods.whyFix')}</legend>
        {VOID_REASONS.map((r) => (
          <label key={r} className="fg-radio">
            <input
              type="radio"
              name={`${ids}-reason`}
              checked={reason === r}
              onChange={() => {
                setReason(r);
                setError(false);
              }}
            />{' '}
            {t(`finished_goods.reasons.${r}`)}
          </label>
        ))}
      </fieldset>
      {reason === 'other' && (
        <div className="field">
          <label htmlFor={`${ids}-other`}>{t('finished_goods.otherReason')}</label>
          <input
            id={`${ids}-other`}
            type="text"
            maxLength={200}
            value={other}
            onChange={(e) => {
              setOther(e.target.value);
              setError(false);
            }}
          />
        </div>
      )}
      {reason === 'wrongItem' && <p className="hint">{t('finished_goods.pickHint')}</p>}
      {error && (
        <p className="error" role="alert">
          <IconWarning /> {t('finished_goods.errors.reasonRequired')}
        </p>
      )}
      <div className="fg-actions">
        {actions.map((a, i) =>
          i === 0 ? (
            <button
              key={a}
              type="submit"
              className={a === 'remove' ? 'danger' : undefined}
              disabled={busy}
            >
              {t(ACTION_LABEL[a])}
            </button>
          ) : (
            <button
              key={a}
              type="button"
              className="danger"
              disabled={busy}
              onClick={() => void go(null, a)}
            >
              {t(ACTION_LABEL[a])}
            </button>
          ),
        )}
        <button type="button" className="secondary" disabled={busy} onClick={onCancel}>
          {t('common.cancel')}
        </button>
      </div>
    </form>
  );
}
