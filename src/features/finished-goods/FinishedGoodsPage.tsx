import { useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useRequiredSession } from '../../app/auth/sessionContext';
import { userStore } from '../../lib/scopedStore';
import { supabase } from '../../lib/supabase';
import { useLiveRefetch } from '../../lib/useLiveRefetch';
import { useNow, useOnline } from '../../lib/useNow';
import { useEntryStaff, usePinReuseMinutes } from '../estimates/estimatesData';
import { startSessionDetailed } from '../estimates/useEstimateOutbox';
import { IconOffline, IconReady, IconWarning } from '../washroom/Icons';
import { useLocalizedName } from '../washroom/localizedName';
import { appErrorCode, errorMessageKey } from '../washroom/rpcError';
import { useMyRoles } from '../washroom/useMyRoles';
import { useAreas } from '../washroom/washroomData';
import { EntryPanel } from './EntryPanel';
import {
  checkDraft,
  emptyDraft,
  finishingItems,
  itemSections,
  parseRecent,
  pushRecent,
  shiftTotals,
  undoSeconds,
  type FgDraft,
  type RecentItem,
} from './fgMath';
import {
  useCurrentFinishingShift,
  useFgItems,
  useMyRecentEntries,
  useShiftDefs,
  useShiftEntries,
  useStaffHomeShifts,
  type FgEntry,
  type FgItemRow,
} from './fgData';
import type { FgBatch } from './fgOutbox';
import { prefillFrom, previewPieces, shiftChoiceNames, type FixAction } from './fixFlow';
import { RecentEntries } from './RecentEntries';
import { ShiftPanel } from './ShiftPanel';
import { useCountText } from './useCountText';
import { fgKeys, readLastFgStaff, useFgOutbox, type FgResult } from './useFgOutbox';
import '../../lib/forms.css';
import '../washroom/washroom.css';
import '../estimates/estimates.css';
import './finished-goods.css';

// Finished goods (PRD E1–E4; owner 2026-11-04/05): the shift manager records what finishing
// processed, item by item: pick the item, type packs + loose (or one count), save. One name + PIN
// per batch of work (the staff session is reused for the plant's window, 10 minutes). No names are
// shown anywhere. Every entry carries a client_id and goes through the device outbox, so nothing is
// lost offline. Owner and managers only.

const UNDO_REASON = 'Undo right after entry';
const RECENT_KEY = 'finishedGoods.recent.v1';

export function FinishedGoodsPage() {
  const { t } = useTranslation();
  const session = useRequiredSession();
  const areas = useAreas();
  const finishing = areas.data?.find((a) => a.kind === 'finishing');
  const plantId = finishing?.plant_id ?? areas.data?.[0]?.plant_id;
  const roles = useMyRoles(session.user.id);
  const myRoles = roles.rolesFor(plantId);
  const allowed = myRoles.has('owner') || myRoles.has('manager');

  if (!roles.isSuccess || !areas.isSuccess) {
    return (
      <main className="form-page">
        <p role="status">{t('common.loading')}</p>
      </main>
    );
  }
  if (!allowed || !plantId) {
    return (
      <main className="form-page">
        <h1>{t('finished_goods.title')}</h1>
        <p className="notice">{t('finished_goods.notAllowed')}</p>
      </main>
    );
  }
  return (
    <FinishedGoodsScreen
      userId={session.user.id}
      plantId={plantId}
      areaId={finishing?.id}
      isOwner={myRoles.has('owner')}
    />
  );
}

type Message =
  | { kind: 'saved'; text: string; entryId: string | null; until: number }
  | { kind: 'phone'; text: string } // saved on the phone: becomes "synced" once nothing waits
  | { kind: 'ok' | 'warn' | 'bad'; text: string };

/** A fix in progress: the old entry is voided only after its replacement saves. */
interface Replacing {
  entry: FgEntry;
  reason: string;
}

function FinishedGoodsScreen({
  userId,
  plantId,
  areaId,
  isOwner,
}: {
  userId: string;
  plantId: string;
  areaId: string | undefined;
  isOwner: boolean;
}) {
  const { t, i18n } = useTranslation();
  const nf = new Intl.NumberFormat(i18n.language);
  const qc = useQueryClient();
  const now = useNow(1000);
  const online = useOnline();
  const localized = useLocalizedName();

  const itemsQ = useFgItems(plantId);
  const shift = useCurrentFinishingShift(areaId);
  const entries = useShiftEntries(shift.data?.id);
  useLiveRefetch(entries.refetch, !!shift.data?.id);
  const staff = useEntryStaff(plantId);
  const reuse = usePinReuseMinutes(plantId);
  const outbox = useFgOutbox(userId, plantId, reuse.data ?? 0);
  const recentQ = useMyRecentEntries(plantId);
  const shiftDefs = useShiftDefs(plantId);
  const homes = useStaffHomeShifts(plantId);
  const countText = useCountText();

  const items = useMemo(() => finishingItems(itemsQ.data ?? []), [itemsQ.data]);
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const nameOf = (i: FgItemRow | undefined) => (i ? localized(i.name, i.name_i18n) : '?');

  const [recent, setRecent] = useState<RecentItem[]>(() => {
    try {
      return parseRecent(userStore(userId).getItem(RECENT_KEY));
    } catch {
      return [];
    }
  });
  const [query, setQuery] = useState('');
  const [openItem, setOpenItem] = useState<FgItemRow | null>(null);
  const [draft, setDraft] = useState<FgDraft>(emptyDraft);
  const [shiftChoice, setShiftChoice] = useState<'own' | 'next'>('own');
  const [replacing, setReplacing] = useState<Replacing | null>(null);
  /** "Wrong item": back to the item list, the counts of this entry kept. */
  const [picking, setPicking] = useState<Replacing | null>(null);
  /** A refused entry being entered again (dismissed once the new one is saved). */
  const [reentering, setReentering] = useState<string | null>(null);
  const [staffId, setStaffId] = useState(() => readLastFgStaff(userId));
  const [pin, setPin] = useState('');
  const [usePinAnyway, setUsePinAnyway] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const cached = outbox.cachedSession(staffId || null, now);
  const needPin = !cached || usePinAnyway;
  const pendingCount = outbox.pending.reduce((n, b) => n + b.entries.length, 0);
  const sections = itemSections(
    items,
    recent.map((r) => r.itemId),
    query,
    nameOf,
  );

  // Undo is offered until its window ends; the confirmation itself stays until the next action.
  const undoLeft = message?.kind === 'saved' ? Math.ceil((message.until - now) / 1000) : 0;

  const shiftLabel = (name: string | null) =>
    name
      ? t(`finished_goods.shiftNames.${name.trim().toLowerCase()}`, { defaultValue: name })
      : null;
  const choiceNames = shiftChoiceNames(
    areaId,
    staffId ? homes.data?.get(staffId) : null,
    shiftDefs.data ?? [],
    shift.data?.name,
  );

  function open(item: FgItemRow, prefill?: Partial<FgDraft>, choice: 'own' | 'next' = 'own') {
    const last = recent.find((r) => r.itemId === item.id);
    setOpenItem(item);
    setDraft({ ...emptyDraft(), packSize: last?.packSize ?? '', ...prefill });
    setShiftChoice(choice);
  }

  function pick(item: FgItemRow) {
    if (picking) {
      const old = picking.entry;
      setReplacing(picking);
      setPicking(null);
      open(
        item,
        prefillFrom(
          {
            packs: old.packs,
            loose: old.loose_pieces,
            packSizeUsed: old.pack_size_used,
            note: old.note,
          },
          item,
          { sameItem: item.id === old.item_type_id, oldPieces: old.pieces },
        ),
      );
      return;
    }
    open(item);
  }

  function close() {
    setOpenItem(null);
    setReplacing(null);
    setReentering(null);
    setDraft(emptyDraft());
    window.setTimeout(() => searchRef.current?.focus(), 0);
  }

  async function save() {
    if (!openItem) return;
    const check = checkDraft(openItem, draft);
    if (!check.ok || !check.args) return;
    if (!staffId) return setMessage({ kind: 'bad', text: t('finished_goods.errors.who') });
    if (needPin && !/^\d{4}$/.test(pin)) {
      return setMessage({ kind: 'bad', text: t('finished_goods.errors.pin') });
    }
    setBusy(true);
    setMessage(null);
    try {
      let sessionId = needPin ? null : (cached?.sessionId ?? null);
      if (needPin) {
        // Check the PIN now when online, so a typo is caught here and nothing is stored with it.
        const s = await startSessionDetailed(staffId, pin);
        if (s.kind === 'pin') {
          setMessage({
            kind: 'bad',
            text: s.error === 'STAFF_LOCKED' ? t('pin.locked') : t('pin.wrong'),
          });
          return;
        }
        if (s.kind === 'rejected') {
          setMessage({ kind: 'bad', text: t(errorMessageKey({ message: s.errorCode })) });
          return;
        }
        if (s.kind === 'ok') {
          sessionId = s.sessionId;
          outbox.rememberNewSession(staffId, {
            sessionId: s.sessionId,
            expiresAt: s.expiresAt ?? null,
          });
        }
        // s.kind === 'retry': offline. Stored with the PIN; it opens a session later.
      }
      const batch: FgBatch = {
        batchId: crypto.randomUUID(),
        staffId,
        pin: needPin ? pin : '',
        sessionId,
        entries: [
          {
            clientId: crypto.randomUUID(),
            itemTypeId: openItem.id,
            packs: check.args.packs,
            loose: check.args.loose,
            packSizeUsed: check.args.packSizeUsed,
            note: check.args.note,
            shiftChoice,
            enteredAt: new Date().toISOString(),
          },
        ],
        createdAt: new Date().toISOString(),
        lastError: null,
      };
      const replaces = replacing
        ? { voidId: replacing.entry.id, reason: replacing.reason }
        : undefined;
      const r = await outbox.submit(batch, replaces);
      const name = nameOf(openItem);
      const nextRecent = pushRecent(recent, { itemId: openItem.id, packSize: draft.packSize });
      setRecent(nextRecent);
      try {
        userStore(userId).setItem(RECENT_KEY, JSON.stringify(nextRecent));
      } catch {
        // not remembered
      }
      setPin('');
      setUsePinAnyway(false);
      if (r.rejectedCode) {
        // The panel stays open with the counts; the refused copy is hidden while it is.
        setReentering(batch.entries[0]?.clientId ?? null);
        setMessage({ kind: 'bad', text: rejectedText(r.rejectedCode) });
        return;
      }
      if (r.stored && reentering) outbox.dismiss(reentering);
      const wasReplacing = !!replacing;
      setQuery('');
      close();
      if (r.result) {
        const msg = savedMessage(r.result, name, Date.now() + undoSeconds(undefined) * 1000);
        // No Undo for a fix: the old entry is already gone, Undo would lose both.
        setMessage(
          wasReplacing && msg.kind === 'saved'
            ? { ...msg, entryId: null, text: `${msg.text} ${t('finished_goods.oldRemoved')}` }
            : msg,
        );
        void qc.invalidateQueries({ queryKey: fgKeys.all });
      } else if (r.stored) {
        setMessage({
          kind: 'phone',
          text:
            t('finished_goods.savedOnPhone', { n: nf.format(check.pieces ?? 0), item: name }) +
            (wasReplacing ? ` ${t('finished_goods.oldRemovedLater')}` : ''),
        });
      } else {
        setMessage({ kind: 'bad', text: t('finished_goods.notStored') });
      }
    } finally {
      setBusy(false);
    }
  }

  function savedMessage(res: FgResult, name: string, until: number): Message {
    const otherShift = !!shift.data && res.shift_instance_id !== shift.data.id;
    return {
      kind: 'saved',
      entryId: res.id,
      until,
      text:
        t('finished_goods.saved', { n: nf.format(res.pieces ?? 0), item: name }) +
        (res.duplicate ? ` ${t('finished_goods.alreadySaved')}` : '') +
        (otherShift ? ` ${t('finished_goods.otherShift')}` : ''),
    };
  }

  function rejectedText(code: string) {
    return code === 'OUT_OF_RANGE_TIMESTAMP'
      ? t('finished_goods.errors.tooOld')
      : `${t('finished_goods.refused')} ${t(errorMessageKey({ message: code }))}`;
  }

  async function voidEntry(id: string, reason: string): Promise<boolean> {
    const res = await supabase.rpc('void_finished_goods', { p_id: id, p_reason: reason });
    void qc.invalidateQueries({ queryKey: fgKeys.all });
    if (res.error) {
      setMessage({
        kind: 'bad',
        text:
          appErrorCode(res.error) === 'NOT_AUTHORIZED'
            ? t('finished_goods.errors.cantChange')
            : t(errorMessageKey(res.error)),
      });
      return false;
    }
    return true;
  }

  async function undo(entryId: string) {
    if (await voidEntry(entryId, UNDO_REASON)) {
      setMessage({ kind: 'ok', text: t('finished_goods.undone') });
    }
  }

  async function onFix(e: FgEntry, reason: string, action: FixAction): Promise<boolean> {
    if (action === 'remove') {
      const ok = await voidEntry(e.id, reason);
      if (ok) setMessage({ kind: 'ok', text: t('finished_goods.voided') });
      return ok;
    }
    setMessage(null);
    setReentering(null);
    if (action === 'pickItem') {
      setOpenItem(null);
      setReplacing(null);
      setQuery('');
      setPicking({ entry: e, reason });
      window.scrollTo({ top: 0 });
      window.setTimeout(() => searchRef.current?.focus(), 0);
      return true;
    }
    const item = byId.get(e.item_type_id);
    if (!item) {
      setMessage({ kind: 'bad', text: t('finished_goods.itemGone') });
      return false;
    }
    setPicking(null);
    setReplacing({ entry: e, reason });
    open(
      item,
      prefillFrom(
        { packs: e.packs, loose: e.loose_pieces, packSizeUsed: e.pack_size_used, note: e.note },
        item,
      ),
    );
    window.scrollTo({ top: 0 });
    return true;
  }

  const countOf = (
    c: { packs: number; loose: number; packSizeUsed: number | null; note: string | null },
    item: FgItemRow | undefined,
  ) => {
    const pieces = previewPieces(c, item);
    const text = countText(c.packs, c.loose, item?.count_mode === 'unit');
    return pieces === null ? text : `${text} = ${nf.format(pieces)}`;
  };

  const staffName = staff.data?.find((s) => s.id === staffId)?.display_name;
  const who = (
    <div className="fg-who">
      <div className="field">
        <label htmlFor="fg-who">{t('finished_goods.whoLabel')}</label>
        <select id="fg-who" value={staffId} onChange={(e) => setStaffId(e.target.value)}>
          <option value="">{t('queue.choose')}</option>
          {(staff.data ?? []).map((s) => (
            <option key={s.id} value={s.id}>
              {s.display_name}
            </option>
          ))}
        </select>
        {staff.data && staff.data.length === 0 && (
          <p className="hint">{t('finished_goods.noStaff')}</p>
        )}
      </div>
      {cached && !usePinAnyway ? (
        <p className="hint">
          {t('finished_goods.pinStillGood', {
            name: staffName ?? '',
            count: Math.max(1, Math.round((cached.expiresAt - now) / 60000)),
          })}{' '}
          <button type="button" className="linkish" onClick={() => setUsePinAnyway(true)}>
            {t('finished_goods.enterPinAnyway')}
          </button>
        </p>
      ) : (
        <PinInput value={pin} onChange={setPin} />
      )}
    </div>
  );

  return (
    <main className="form-page fg-page">
      <h1>{t('finished_goods.title')}</h1>

      <div role="status" aria-live="polite" className="fg-status">
        {message?.kind === 'saved' ? (
          <div className="notice notice-ok fg-saved">
            <p>
              <IconReady /> {message.text}
            </p>
            {message.entryId && undoLeft > 0 && (
              <button
                type="button"
                className="secondary"
                onClick={() => void undo(message.entryId as string)}
              >
                {t('finished_goods.undo', { count: Math.max(undoLeft, 0) })}
              </button>
            )}
          </div>
        ) : message?.kind === 'phone' ? (
          pendingCount > 0 ? (
            <p className="notice notice-warn">
              <IconOffline /> {message.text}
            </p>
          ) : (
            <p className="notice notice-ok">
              <IconReady /> {t('finished_goods.synced')}
            </p>
          )
        ) : message ? (
          <p className={`notice notice-${message.kind}`}>
            {message.kind === 'ok' ? (
              <IconReady />
            ) : message.kind === 'warn' ? (
              <IconOffline />
            ) : (
              <IconWarning />
            )}{' '}
            {message.text}
          </p>
        ) : null}
        {pendingCount > 0 && (
          <p className="notice notice-warn">
            <IconOffline /> {t('finished_goods.waitingToSend', { count: pendingCount })}
          </p>
        )}
      </div>
      {!online && (
        <p className="notice notice-warn">
          <IconOffline /> {t('finished_goods.offline')}
        </p>
      )}
      {outbox.needsPin && <RePin staffId={outbox.needsPin.staffId} onPin={outbox.retryWithPin} />}
      {outbox.replaceFailed > 0 && (
        <div className="notice notice-bad" role="alert">
          <p>
            <IconWarning /> {t('finished_goods.replaceFailed', { count: outbox.replaceFailed })}
          </p>
          <button type="button" className="secondary" onClick={outbox.clearReplaceFailed}>
            {t('finished_goods.gotIt')}
          </button>
        </div>
      )}
      {outbox.rejected
        .filter((r) => r.clientId !== reentering)
        .map((r) => {
          const item = byId.get(r.itemTypeId);
          return (
            <div key={r.clientId} className="notice notice-bad" role="alert">
              <p>
                <IconWarning />{' '}
                {t('finished_goods.rejectedCount', { item: nameOf(item), count: countOf(r, item) })}{' '}
                {rejectedText(r.errorCode)}
              </p>
              <div className="fg-actions">
                {item && (
                  <button
                    type="button"
                    onClick={() => {
                      setReplacing(null);
                      setPicking(null);
                      setReentering(r.clientId);
                      setMessage(null);
                      open(item, prefillFrom(r, item), r.shiftChoice);
                      window.scrollTo({ top: 0 });
                    }}
                  >
                    {t('finished_goods.enterAgain')}
                  </button>
                )}
                <button type="button" className="danger" onClick={() => outbox.dismiss(r.clientId)}>
                  {t('finished_goods.throwAway')}
                </button>
              </div>
            </div>
          );
        })}

      {openItem ? (
        <EntryPanel
          item={openItem}
          itemName={nameOf(openItem)}
          draft={draft}
          onDraft={setDraft}
          shiftChoice={shiftChoice}
          onShiftChoice={setShiftChoice}
          who={who}
          busy={busy}
          replacing={!!replacing}
          ownShiftName={shiftLabel(choiceNames.own)}
          nextShiftName={shiftLabel(choiceNames.next)}
          onSave={() => void save()}
          onCancel={close}
        />
      ) : (
        <section aria-labelledby="fg-pick-title">
          {shift.data && entries.data && (
            <a className="fg-jump" href="#fg-shift">
              {t('finished_goods.jumpToShift', {
                n: nf.format(shiftTotals(entries.data).pieces),
                count: shiftTotals(entries.data).pieces,
              })}
            </a>
          )}
          <h2 id="fg-pick-title" className="fg-pick-title">
            {picking ? t('finished_goods.pickRightTitle') : t('finished_goods.pickTitle')}
          </h2>
          {picking && (
            <div className="notice notice-warn">
              <p>
                {t('finished_goods.pickRightHint', {
                  item: nameOf(byId.get(picking.entry.item_type_id)),
                  count: countOf(
                    {
                      packs: picking.entry.packs,
                      loose: picking.entry.loose_pieces,
                      packSizeUsed: picking.entry.pack_size_used,
                      note: null,
                    },
                    byId.get(picking.entry.item_type_id),
                  ),
                })}
              </p>
              <button type="button" className="secondary" onClick={() => setPicking(null)}>
                {t('common.cancel')}
              </button>
            </div>
          )}
          <div className="field">
            <label htmlFor="fg-search">{t('finished_goods.searchLabel')}</label>
            <input
              id="fg-search"
              ref={searchRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoComplete="off"
            />
          </div>
          {itemsQ.isPending && <p role="status">{t('common.loading')}</p>}
          {itemsQ.isError && <p className="error">{t(errorMessageKey(itemsQ.error))}</p>}
          {itemsQ.isSuccess && items.length === 0 && (
            <p className="hint">{t('finished_goods.noItems')}</p>
          )}
          {sections.map((s) => (
            <div key={s.key} className="fg-section">
              <h3>
                {s.key === 'results'
                  ? t('finished_goods.results', { count: s.items.length })
                  : t(`finished_goods.sections.${s.key}`)}
              </h3>
              {s.items.length === 0 ? (
                <p className="hint">{t('finished_goods.noMatch')}</p>
              ) : (
                <ul className="fg-items">
                  {s.items.map((i) => (
                    <li key={`${s.key}-${i.id}`}>
                      <button type="button" className="fg-item" onClick={() => pick(i)}>
                        <span className="fg-item-name">{nameOf(i)}</span>
                        <span className="fg-item-unit">
                          {i.count_mode === 'unit'
                            ? t('finished_goods.byUnit')
                            : i.pack_size
                              ? t('finished_goods.packOf', { size: nf.format(i.pack_size) })
                              : t('finished_goods.byPack')}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </section>
      )}

      <ShiftPanel
        shift={shift.isSuccess ? shift.data : undefined}
        entries={entries.data}
        loading={entries.isPending && !!shift.data}
        error={shift.isError || entries.isError}
        items={byId}
        nameOf={nameOf}
        onFix={onFix}
      />
      <RecentEntries
        entries={recentQ.data}
        currentShiftId={shift.data?.id ?? null}
        items={byId}
        nameOf={nameOf}
        onFix={onFix}
        showFixUntil={!isOwner}
      />
    </main>
  );
}

/** 4-digit PIN box (same pattern as the estimates screen: no password-manager prompts). */
function PinInput({
  value,
  onChange,
  id = 'fg-pin',
}: {
  value: string;
  onChange: (v: string) => void;
  id?: string;
}) {
  const { t } = useTranslation();
  return (
    <div className="field">
      <label htmlFor={id}>{t('finished_goods.pinLabel')}</label>
      <input
        id={id}
        name="entry-pin"
        className="pin-input"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={4}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 4))}
        data-1p-ignore="true"
        data-lpignore="true"
        data-form-type="other"
        aria-describedby={`${id}-hint`}
      />
      <p id={`${id}-hint`} className="hint">
        {t('finished_goods.pinHint')}
      </p>
    </div>
  );
}

/** Waiting entries need the PIN again (wrong, changed, expired, or the person was locked). */
function RePin({
  staffId,
  onPin,
}: {
  staffId: string;
  onPin: (staffId: string, pin: string) => Promise<number>;
}) {
  const { t } = useTranslation();
  const [pin, setPin] = useState('');
  return (
    <form
      className="notice notice-bad"
      noValidate
      autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault();
        if (/^\d{4}$/.test(pin)) void onPin(staffId, pin).then(() => setPin(''));
      }}
    >
      <p role="alert">
        <IconWarning /> {t('finished_goods.needsPin')}
      </p>
      <PinInput id="fg-repin" value={pin} onChange={setPin} />
      <button type="submit">{t('finished_goods.sendNow')}</button>
    </form>
  );
}
