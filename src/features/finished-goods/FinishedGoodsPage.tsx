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
import { errorMessageKey } from '../washroom/rpcError';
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
  useShiftEntries,
  type FgEntry,
  type FgItemRow,
} from './fgData';
import type { FgBatch } from './fgOutbox';
import { ShiftPanel } from './ShiftPanel';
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
  return <FinishedGoodsScreen userId={session.user.id} plantId={plantId} areaId={finishing?.id} />;
}

type Message =
  | { kind: 'saved'; text: string; entryId: string | null; until: number }
  | { kind: 'phone'; text: string } // saved on the phone: becomes "synced" once nothing waits
  | { kind: 'ok' | 'warn' | 'bad'; text: string };

function FinishedGoodsScreen({
  userId,
  plantId,
  areaId,
}: {
  userId: string;
  plantId: string;
  areaId: string | undefined;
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
  const [replacing, setReplacing] = useState(false);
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

  function open(item: FgItemRow, prefill?: Partial<FgDraft>) {
    const last = recent.find((r) => r.itemId === item.id);
    setOpenItem(item);
    setDraft({ ...emptyDraft(), packSize: last?.packSize ?? '', ...prefill });
    setShiftChoice('own');
  }

  function close() {
    setOpenItem(null);
    setReplacing(false);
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
            text:
              s.error === 'STAFF_LOCKED'
                ? t('finished_goods.errors.locked')
                : t('finished_goods.errors.wrongPin'),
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
      const r = await outbox.submit(batch);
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
        setMessage({ kind: 'bad', text: rejectedText(r.rejectedCode) });
        return;
      }
      setQuery('');
      close();
      if (r.result) {
        setMessage(savedMessage(r.result, name, Date.now() + undoSeconds(undefined) * 1000));
        void qc.invalidateQueries({ queryKey: fgKeys.all });
      } else if (r.stored) {
        setMessage({
          kind: 'phone',
          text: t('finished_goods.savedOnPhone', { n: nf.format(check.pieces ?? 0), item: name }),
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
      setMessage({ kind: 'bad', text: t(errorMessageKey(res.error)) });
      return false;
    }
    return true;
  }

  async function undo(entryId: string) {
    if (await voidEntry(entryId, UNDO_REASON)) {
      setMessage({ kind: 'ok', text: t('finished_goods.undone') });
    }
  }

  async function onVoid(e: FgEntry, reason: string, reenter: boolean) {
    const ok = await voidEntry(e.id, reason);
    if (!ok) return false;
    const item = byId.get(e.item_type_id);
    if (reenter && item) {
      setReplacing(true);
      open(item, {
        packs: item.count_mode === 'unit' ? '' : String(e.packs || ''),
        loose: String(e.loose_pieces || ''),
        packSize:
          e.pack_size_used !== null && e.pack_size_used !== item.pack_size
            ? String(e.pack_size_used)
            : '',
      });
      window.scrollTo({ top: 0 });
    } else {
      setMessage({ kind: 'ok', text: t('finished_goods.voided') });
    }
    return true;
  }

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
      {outbox.rejected.map((r) => (
        <div key={r.clientId} className="notice notice-bad" role="alert">
          <p>
            <IconWarning /> {t('finished_goods.rejected', { item: nameOf(byId.get(r.itemTypeId)) })}{' '}
            {rejectedText(r.errorCode)}
          </p>
          <button type="button" className="secondary" onClick={() => outbox.dismiss(r.clientId)}>
            {t('station.dismiss')}
          </button>
        </div>
      ))}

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
          replacing={replacing}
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
            {t('finished_goods.pickTitle')}
          </h2>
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
                      <button type="button" className="fg-item" onClick={() => open(i)}>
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
        onVoid={onVoid}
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
