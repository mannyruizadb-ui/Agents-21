import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { IconWarning } from '../washroom/Icons';
import { errorMessageKey } from '../washroom/rpcError';
import type { Amount, FinishItem } from './finishedLogic';
import type { RejectedFinished } from './finishedOutbox';
import { reentryAmount, reentryFields, type ReentryFields } from './refusedFinished';
import { useItemName } from './useItemName';

// Lines the server refused (review 2026-12-25, #3): the count, then each line with "Enter it again"
// (reopens it prefilled, sends a NEW line) and "Throw away". A refused line only goes once it was
// entered again (and stored) or thrown away on purpose: a count is never lost by itself.

type Kind = 'saved' | 'waiting' | 'rejected' | 'notStored';

export function RefusedLines({
  rejected,
  byId,
  busy,
  onReenter,
  onThrowAway,
}: {
  rejected: readonly RejectedFinished[];
  byId: ReadonlyMap<string, FinishItem>;
  busy: boolean;
  /** Sends the new line; resolves with what happened to it. */
  onReenter: (r: RejectedFinished, item: FinishItem, amount: Amount) => Promise<Kind>;
  onThrowAway: (clientId: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const nameOf = useItemName();
  const num = new Intl.NumberFormat(i18n.language);
  const [open, setOpen] = useState<{ clientId: string; fields: ReentryFields } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const id = useId();

  if (rejected.length === 0) return null;

  async function submit(e: FormEvent, r: RejectedFinished, item: FinishItem) {
    e.preventDefault();
    if (!open) return;
    const amount = reentryAmount(r, item, open.fields);
    if (!amount) {
      setProblem(t('finished.countInvalid'));
      return;
    }
    setProblem(null);
    const kind = await onReenter(r, item, amount);
    if (kind === 'notStored') setProblem(t('finished.notStored'));
    else setOpen(null);
  }

  return (
    <section className="fg-rejected-box" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="error" role="alert">
        <IconWarning /> {t('finished.refusedCount', { count: rejected.length })}
      </h2>
      <ul className="fg-rejected">
        {rejected.map((r) => {
          const item = byId.get(r.itemTypeId);
          const editing = open?.clientId === r.clientId ? open : null;
          return (
            <li key={r.clientId}>
              <p className="error">
                {t('finished.rejectedLine', {
                  pieces: num.format(r.packs * (r.packSizeUsed ?? 0) + r.loose),
                  name: nameOf(item) || t('finished.unknownItem'),
                  why: t(errorMessageKey({ message: r.errorCode })),
                })}
              </p>
              {editing && item ? (
                <form
                  className="fg-reenter"
                  onSubmit={(e) => void submit(e, r, item)}
                  noValidate
                  autoComplete="off"
                >
                  {editing.fields.packs !== null && (
                    <label>
                      {t('finished.packsLabel', {
                        n: num.format(r.packSizeUsed ?? item.pack_size ?? 0),
                      })}
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        value={editing.fields.packs}
                        onChange={(e) =>
                          setOpen({
                            ...editing,
                            fields: { ...editing.fields, packs: e.target.value },
                          })
                        }
                      />
                    </label>
                  )}
                  <label>
                    {editing.fields.packs !== null
                      ? t('finished.leftoverLabel')
                      : t('finished.unitLabel')}
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={editing.fields.loose}
                      onChange={(e) =>
                        setOpen({
                          ...editing,
                          fields: { ...editing.fields, loose: e.target.value },
                        })
                      }
                    />
                  </label>
                  {problem && (
                    <p className="error" role="alert">
                      {problem}
                    </p>
                  )}
                  <div className="actions">
                    <button type="submit" className="fg-add" disabled={busy}>
                      {t('finished.saveAgain')}
                    </button>
                    <button type="button" className="secondary" onClick={() => setOpen(null)}>
                      {t('common.cancel')}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="actions">
                  {item && (
                    <button
                      type="button"
                      onClick={() => {
                        setProblem(null);
                        setOpen({ clientId: r.clientId, fields: reentryFields(r) });
                      }}
                    >
                      {t('finished.enterAgain')}
                    </button>
                  )}
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => onThrowAway(r.clientId)}
                  >
                    {t('finished.throwAway')}
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
