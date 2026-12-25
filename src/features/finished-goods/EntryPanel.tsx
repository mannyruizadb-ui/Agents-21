import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { IconWarning } from '../washroom/Icons';
import { checkDraft, LIMITS, pressKey, type FgDraft, type FgProblem } from './fgMath';
import type { FgItemRow } from './fgData';

// Quantity entry for one item (PRD E1): pack items get Packs + Loose with the pack size ("× 100")
// and a live total; unit items get one count. A big on-screen keypad (≥ 56 px keys) types into the
// active field. The fields are real numeric inputs, so the phone keyboard and dictation work too.
// Keypad keys never take focus, so the phone keyboard stays closed while they are used.

type Field = 'packs' | 'loose';

export interface EntryPanelProps {
  item: FgItemRow;
  itemName: string;
  draft: FgDraft;
  onDraft: (d: FgDraft) => void;
  shiftChoice: 'own' | 'next';
  onShiftChoice: (c: 'own' | 'next') => void;
  /** Who + PIN block (rendered above Save). */
  who: ReactNode;
  busy: boolean;
  /** Set when this entry will replace (fix) an earlier one. */
  replacing: boolean;
  /** Names behind "My shift" / "Next shift" when known (e.g. "Night"). */
  ownShiftName?: string | null;
  nextShiftName?: string | null;
  onSave: (confirmedBig: boolean) => void;
  onCancel: () => void;
}

const PROBLEM_KEY: Record<FgProblem, string> = {
  NOTHING: 'finished_goods.errors.nothing',
  NOT_A_NUMBER: 'finished_goods.errors.notANumber',
  PACKS_RANGE: 'finished_goods.errors.packsRange',
  LOOSE_RANGE: 'finished_goods.errors.looseRange',
  PACK_SIZE_RANGE: 'finished_goods.errors.packSizeRange',
  NO_PACK_SIZE: 'finished_goods.errors.noPackSize',
  NOTE_TOO_LONG: 'finished_goods.errors.noteTooLong',
};

export function EntryPanel(p: EntryPanelProps) {
  const { t, i18n } = useTranslation();
  const nf = new Intl.NumberFormat(i18n.language);
  const ids = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const unit = p.item.count_mode === 'unit';
  const [active, setActive] = useState<Field>(unit ? 'loose' : 'packs');
  const [showMore, setShowMore] = useState(p.draft.packSize !== '' || p.draft.note !== '');
  const [askBig, setAskBig] = useState(false);
  const [tried, setTried] = useState(false);
  const check = checkDraft(p.item, p.draft);

  useEffect(() => {
    headingRef.current?.focus();
  }, [p.item.id]);

  const set = (patch: Partial<FgDraft>) => {
    setAskBig(false);
    p.onDraft({ ...p.draft, ...patch });
  };
  const key = (k: string) => set({ [active]: pressKey(p.draft[active], k) });

  function submit(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (!check.ok) return;
    if (check.big && !askBig) {
      setAskBig(true);
      return;
    }
    p.onSave(askBig);
  }

  const total = check.pieces === null ? '—' : nf.format(check.pieces);
  const packsN = Number(p.draft.packs || 0);
  const looseN = Number(p.draft.loose || 0);
  const totalLine = unit
    ? t('finished_goods.totalUnit', { total })
    : t('finished_goods.totalPack', {
        packs: nf.format(packsN),
        size: check.packSize === null ? '?' : nf.format(check.packSize),
        loose: nf.format(looseN),
        total,
      });
  const showProblems = tried && !check.ok;

  const fieldBox = (field: Field, label: string, hint?: string) => {
    const id = `${ids}-${field}`;
    return (
      <div className={`fg-field${active === field ? ' fg-field-active' : ''}`}>
        <label htmlFor={id}>{label}</label>
        <input
          id={id}
          className="fg-count mono"
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          enterKeyHint="done"
          value={p.draft[field]}
          placeholder="0"
          onFocus={() => setActive(field)}
          onChange={(e) => set({ [field]: e.target.value.replace(/\D/g, '').slice(0, 7) })}
          aria-describedby={hint ? `${id}-hint` : undefined}
        />
        {hint && (
          <p id={`${id}-hint`} className="fg-field-hint">
            {hint}
          </p>
        )}
      </div>
    );
  };

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
  const noFocus = (e: PointerEvent | MouseEvent) => e.preventDefault();

  return (
    <section className="fg-entry card" aria-labelledby={`${ids}-title`}>
      <h2 id={`${ids}-title`} ref={headingRef} tabIndex={-1} className="fg-entry-title">
        {p.itemName}
      </h2>
      {p.replacing && <p className="hint">{t('finished_goods.replacingHint')}</p>}
      <form onSubmit={submit} noValidate autoComplete="off">
        <div className={unit ? 'fg-fields one' : 'fg-fields'}>
          {unit ? (
            fieldBox('loose', t('finished_goods.countLabel'))
          ) : (
            <>
              {fieldBox(
                'packs',
                t('finished_goods.packsLabel'),
                check.packSize === null
                  ? t('finished_goods.noPackSizeHint')
                  : t('finished_goods.packOf', { size: nf.format(check.packSize) }),
              )}
              {fieldBox('loose', t('finished_goods.looseLabel'))}
            </>
          )}
        </div>

        <p className="fg-total" aria-live="polite">
          <span className="mono">{totalLine}</span>
        </p>
        {check.looseWarning && (
          <p className="notice notice-warn">
            <IconWarning />{' '}
            {t('finished_goods.looseWarning', { size: nf.format(check.packSize ?? 0) })}
          </p>
        )}

        <div className="fg-keypad" role="group" aria-label={t('finished_goods.keypadLabel')}>
          {keys.map((k) => (
            <button
              key={k}
              type="button"
              onPointerDown={noFocus}
              onMouseDown={noFocus}
              onClick={() => key(k)}
            >
              {k}
            </button>
          ))}
          <button
            type="button"
            className="fg-key-zero"
            onPointerDown={noFocus}
            onMouseDown={noFocus}
            onClick={() => key('0')}
          >
            0
          </button>
          <button
            type="button"
            className="secondary fg-key-half"
            onPointerDown={noFocus}
            onMouseDown={noFocus}
            onClick={() => key('clear')}
          >
            {t('finished_goods.keyClear')}
          </button>
          <button
            type="button"
            className="secondary fg-key-half"
            onPointerDown={noFocus}
            onMouseDown={noFocus}
            onClick={() => key('back')}
          >
            <span aria-hidden="true">⌫ </span>
            {t('finished_goods.keyDelete')}
          </button>
          {!unit && (
            <button
              type="button"
              className="secondary fg-key-wide"
              onPointerDown={noFocus}
              onMouseDown={noFocus}
              onClick={() => setActive(active === 'packs' ? 'loose' : 'packs')}
            >
              {active === 'packs' ? t('finished_goods.keyToLoose') : t('finished_goods.keyToPacks')}
            </button>
          )}
        </div>

        <button
          type="button"
          className="linkish fg-more-toggle"
          aria-expanded={showMore}
          onClick={() => setShowMore((v) => !v)}
        >
          {t('finished_goods.moreOptions')}
        </button>
        {showMore && (
          <div className="fg-more">
            {!unit && (
              <div className="field">
                <label htmlFor={`${ids}-size`}>{t('finished_goods.packSizeLabel')}</label>
                <input
                  id={`${ids}-size`}
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={p.draft.packSize}
                  placeholder={p.item.pack_size ? String(p.item.pack_size) : ''}
                  onChange={(e) => set({ packSize: e.target.value.replace(/\D/g, '').slice(0, 5) })}
                  aria-describedby={`${ids}-size-hint`}
                />
                <p id={`${ids}-size-hint`} className="hint">
                  {t('finished_goods.packSizeHint')}
                </p>
              </div>
            )}
            <div className="field">
              <label htmlFor={`${ids}-note`}>{t('finished_goods.noteLabel')}</label>
              <input
                id={`${ids}-note`}
                type="text"
                maxLength={LIMITS.noteMax}
                value={p.draft.note}
                onChange={(e) => set({ note: e.target.value })}
                aria-describedby={`${ids}-note-hint`}
              />
              <p id={`${ids}-note-hint`} className="hint">
                {t('finished_goods.noteHint', { count: LIMITS.noteMax - [...p.draft.note].length })}
              </p>
            </div>
            <fieldset className="fg-shift-choice">
              <legend>{t('finished_goods.countsFor')}</legend>
              <label>
                <input
                  type="radio"
                  name={`${ids}-shift`}
                  checked={p.shiftChoice === 'own'}
                  onChange={() => p.onShiftChoice('own')}
                />{' '}
                {p.ownShiftName
                  ? t('finished_goods.myShiftNamed', { name: p.ownShiftName })
                  : t('finished_goods.myShift')}
              </label>
              <label>
                <input
                  type="radio"
                  name={`${ids}-shift`}
                  checked={p.shiftChoice === 'next'}
                  onChange={() => p.onShiftChoice('next')}
                />{' '}
                {p.nextShiftName
                  ? t('finished_goods.nextShiftNamed', { name: p.nextShiftName })
                  : t('finished_goods.nextShift')}
              </label>
            </fieldset>
          </div>
        )}

        {p.who}

        {showProblems && (
          <div className="notice notice-bad" role="alert">
            {check.problems.map((pr) => (
              <p key={pr}>
                <IconWarning />{' '}
                {t(PROBLEM_KEY[pr], {
                  max: nf.format(pr === 'PACKS_RANGE' ? LIMITS.packsMax : LIMITS.looseMax),
                })}
              </p>
            ))}
          </div>
        )}
        {askBig && (
          <p className="notice notice-warn" role="alert">
            <IconWarning /> {t('finished_goods.bigConfirm', { total })}
          </p>
        )}
        <div className="fg-actions">
          <button type="submit" className="fg-save" disabled={p.busy}>
            {p.busy
              ? t('finished_goods.saving')
              : askBig
                ? t('finished_goods.saveBigYes', { total })
                : t('finished_goods.save', { total })}
          </button>
          <button
            type="button"
            className="secondary"
            onClick={askBig ? () => setAskBig(false) : p.onCancel}
          >
            {askBig ? t('finished_goods.fixIt') : t('common.cancel')}
          </button>
        </div>
      </form>
    </section>
  );
}
