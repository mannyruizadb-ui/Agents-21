import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { useRequiredSession } from '../../app/auth/sessionContext';
import { useLocalNames } from '../../lib/seededNames';
import { userStore } from '../../lib/scopedStore';
import { supabase } from '../../lib/supabase';
import { useNow } from '../../lib/useNow';
import { useEntryStaff, usePinReuseMinutes } from '../estimates/estimatesData';
import {
  forgetSession,
  readSession,
  rememberSession,
  sessionEnd,
  validSession,
} from '../estimates/sessionCache';
import { startSessionDetailed } from '../estimates/useEstimateOutbox';
import { useLayoutRole } from '../home/layoutData';
import { IconRewash, IconWarning } from './Icons';
import { appErrorCode, errorMessageKey, toRpcError } from './rpcError';
import { WashGroupLabel } from './WashGroupLabel';
import { useLocalizedName } from './localizedName';
import {
  addWindowStart,
  canRemove,
  defaultChoice,
  fixErrorKey,
  presetOf,
  REASON_MAX,
  reasonToSend,
  REMOVE_REASONS,
  timeChoices,
  type RemoveReason,
  pickedQueueItem,
  queueMatches,
} from './washerFix';
import { fixKeys, useFixShifts, useRecentWasherLoads, type RecentLoad } from './washerFixData';
import {
  pickArea,
  useAreas,
  useQueue,
  useWashers,
  useWashGroups,
  washroomKeys,
  type WashGroupRow,
} from './washroomData';
import '../../lib/forms.css';
import './washerfix.css';

// Fix a washer load (owner 2026-12-25; owner + managers): remove a load tapped by mistake, or add
// one that was never tapped. Both are confirmed with name + PIN (the same staff session as
// estimates and finished goods, good for the plant's reuse window). Managers can fix loads of the
// running washroom shift or of one that ended in the last 5 hours; the owner the last 30 days. The
// server decides (void_washer_load / add_missed_washer_load); this screen only offers what it would
// accept. Online only: a correction is never stored on the phone.

type Msg = { ok: boolean; text: string } | null;

/** Epoch ms → the value of a datetime-local box (the phone's local time, to the minute). */
function toLocalInput(ms: number): string {
  return new Date(ms - new Date(ms).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function useClock() {
  const { i18n } = useTranslation();
  return (iso: string | number, nowMs: number) => {
    const d = new Date(iso);
    const sameDay = new Date(nowMs).toDateString() === d.toDateString();
    // Within a week the weekday is clear; further away (the owner's 30 days) it needs the date.
    const withinWeek = Math.abs(d.getTime() - nowMs) < 6 * 24 * 3_600_000;
    return new Intl.DateTimeFormat(i18n.language, {
      ...(sameDay ? {} : withinWeek ? { weekday: 'short' } : { month: 'short', day: 'numeric' }),
      hour: 'numeric',
      minute: '2-digit',
    }).format(d);
  };
}

/** Name + PIN, reusing a still-open staff session (then no PIN is asked). */
function useStaffSession(userId: string, plantId: string | undefined) {
  const reuse = usePinReuseMinutes(plantId).data ?? 0;
  const cachedFor = (staffId: string) =>
    plantId
      ? validSession(readSession(userStore(userId)), Date.now(), { userId, plantId, staffId })
      : null;
  /** A session id, or the message key of why there is none. */
  async function open(staffId: string, pin: string): Promise<{ id: string } | { error: string }> {
    const cached = cachedFor(staffId);
    if (cached) return { id: cached.sessionId };
    if (!/^\d{4}$/.test(pin)) return { error: 'washerFix.errors.pin' };
    const s = await startSessionDetailed(staffId, pin);
    if (s.kind === 'pin') return { error: s.error === 'STAFF_LOCKED' ? 'pin.locked' : 'pin.wrong' };
    if (s.kind === 'retry') return { error: 'errors.network' };
    if (s.kind === 'rejected') return { error: errorMessageKey({ message: s.errorCode }) };
    const end = sessionEnd(s.expiresAt ?? null, Date.now(), reuse);
    if (end !== null && plantId) {
      rememberSession(userStore(userId), {
        userId,
        plantId,
        staffId,
        sessionId: s.sessionId,
        expiresAt: end,
      });
    }
    return { id: s.sessionId };
  }
  const forget = () => forgetSession(userStore(userId));
  return { cachedFor, open, forget };
}

function WhoAndPin({
  idBase,
  plantId,
  staffId,
  onStaff,
  pin,
  onPin,
  pinNeeded,
}: {
  idBase: string;
  plantId: string | undefined;
  staffId: string;
  onStaff: (id: string) => void;
  pin: string;
  onPin: (pin: string) => void;
  pinNeeded: boolean;
}) {
  const { t } = useTranslation();
  const staff = useEntryStaff(plantId);
  return (
    <>
      <div className="field">
        <label htmlFor={`${idBase}-who`}>{t('washerFix.who')}</label>
        <select id={`${idBase}-who`} value={staffId} onChange={(e) => onStaff(e.target.value)}>
          <option value="">{t('washerFix.chooseName')}</option>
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
      {pinNeeded ? (
        <div className="field">
          <label htmlFor={`${idBase}-pin`}>{t('finished_goods.pinLabel')}</label>
          <input
            id={`${idBase}-pin`}
            name="entry-pin"
            className="pin-input"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={4}
            value={pin}
            onChange={(e) => onPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
            data-1p-ignore="true"
            data-lpignore="true"
            data-form-type="other"
          />
        </div>
      ) : (
        staffId && <p className="hint">{t('washerFix.pinNotNeeded')}</p>
      )}
    </>
  );
}

function RemoveForm({
  load,
  plantId,
  userId,
  onDone,
  onCancel,
}: {
  load: RecentLoad;
  plantId: string;
  userId: string;
  onDone: (text: string) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const staffSession = useStaffSession(userId, plantId);
  const [reason, setReason] = useState<RemoveReason | null>(null);
  const [other, setOther] = useState('');
  const [staffId, setStaffId] = useState(() => readSession(userStore(userId))?.staffId ?? '');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pinNeeded = !staffId || !staffSession.cachedFor(staffId);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const text = reasonToSend(reason, other);
    if (!reason) return setError(t('washerFix.errors.reason'));
    if (!text) return setError(t('washerFix.errors.otherText', { max: REASON_MAX }));
    if (!staffId) return setError(t('washerFix.errors.who'));
    setBusy(true);
    setError('');
    try {
      const s = await staffSession.open(staffId, pin);
      if ('error' in s) return setError(t(s.error));
      const res = await supabase.rpc('void_washer_load', {
        p_staff_session_id: s.id,
        p_cycle_id: load.id,
        p_reason: text,
      });
      if (res.error) {
        const code = appErrorCode(res.error);
        if (code === 'STAFF_SESSION_REQUIRED') staffSession.forget();
        return setError(
          t(fixErrorKey(code, toRpcError(res.error).detail) || errorMessageKey(res.error)),
        );
      }
      onDone(t('washerFix.removed'));
    } finally {
      setBusy(false);
      setPin('');
    }
  }

  return (
    <form className="wf-form" noValidate autoComplete="off" onSubmit={(e) => void onSubmit(e)}>
      <fieldset>
        <legend>{t('washerFix.whyRemove')}</legend>
        {REMOVE_REASONS.map((r) => (
          <label key={r} className="wf-radio">
            <input
              type="radio"
              name={`reason-${load.id}`}
              checked={reason === r}
              onChange={() => setReason(r)}
            />
            <span>{t(`washerFix.reasons.${r}`)}</span>
          </label>
        ))}
      </fieldset>
      {reason === 'other' && (
        <div className="field">
          <label htmlFor={`other-${load.id}`}>{t('washerFix.otherLabel')}</label>
          <input
            id={`other-${load.id}`}
            type="text"
            maxLength={REASON_MAX}
            value={other}
            onChange={(e) => setOther(e.target.value)}
          />
        </div>
      )}
      <WhoAndPin
        idBase={`rm-${load.id}`}
        plantId={plantId}
        staffId={staffId}
        onStaff={setStaffId}
        pin={pin}
        onPin={setPin}
        pinNeeded={pinNeeded}
      />
      <p role="alert" className="error">
        {error}
      </p>
      <div className="actions">
        <button type="submit" className="danger" disabled={busy}>
          {busy ? t('washerFix.removing') : t('washerFix.confirmRemove')}
        </button>
        <button type="button" className="secondary" onClick={onCancel}>
          {t('common.cancel')}
        </button>
      </div>
    </form>
  );
}

function AddForm({
  plantId,
  areaId,
  userId,
  isOwner,
  machineId,
  onDone,
  onCancel,
}: {
  plantId: string;
  areaId: string;
  userId: string;
  isOwner: boolean;
  machineId: string;
  onDone: (text: string) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const names = useLocalNames();
  const localized = useLocalizedName();
  const clock = useClock();
  const washers = useWashers(areaId);
  const groups = useWashGroups(plantId);
  const queue = useQueue(areaId);
  const shifts = useFixShifts(isOwner ? undefined : areaId);
  const staffSession = useStaffSession(userId, plantId);
  const [openedAt] = useState(() => Date.now());
  const windowStart = addWindowStart(openedAt, isOwner, shifts.data ?? []);
  // Owner: up to 30 days, so a date + time box; managers pick from the allowed times only.
  const choices =
    !isOwner && windowStart !== null ? timeChoices(windowStart, openedAt) : ([] as number[]);
  const [washer, setWasher] = useState(machineId);
  const [group, setGroup] = useState('');
  const [time, setTime] = useState<number | null>(null);
  const [ownerTime, setOwnerTime] = useState(() => toLocalInput(openedAt - 10 * 60_000));
  const [rewash, setRewash] = useState(false);
  // undefined = not touched: one open match is preselected (and shown), otherwise none.
  const [queueChoice, setQueueChoice] = useState<string | undefined>(undefined);
  const [staffId, setStaffId] = useState(() => readSession(userStore(userId))?.staffId ?? '');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const clientId = useRef(crypto.randomUUID());
  const pinNeeded = !staffId || !staffSession.cachedFor(staffId);
  const washerId = washer || washers.data?.[0]?.id || '';
  const pickedTime = time ?? defaultChoice(choices, openedAt);
  const matches = queueMatches(queue.data ?? [], group);
  const queueItemId = pickedQueueItem(matches, queueChoice);
  const queueItem = matches.find((q) => q.id === queueItemId);

  if (!isOwner && shifts.isPending) return <p role="status">{t('common.loading')}</p>;
  if (!isOwner && windowStart === null) {
    return (
      <div className="wf-form">
        <p className="notice">
          <IconWarning /> {t('washerFix.noShift')}
        </p>
        <button type="button" className="secondary" onClick={onCancel}>
          {t('common.cancel')}
        </button>
      </div>
    );
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    let started: number | null = pickedTime;
    if (isOwner) {
      started = ownerTime ? new Date(ownerTime).getTime() : NaN;
      if (Number.isNaN(started) || started > Date.now() || started < (windowStart ?? 0)) {
        return setError(t('washerFix.errors.ownerTime'));
      }
    }
    if (!washerId) return setError(t('washerFix.errors.washer'));
    if (!group) return setError(t('washerFix.errors.group'));
    if (started === null) return setError(t('washerFix.errors.time'));
    if (!staffId) return setError(t('washerFix.errors.who'));
    setBusy(true);
    setError('');
    try {
      const s = await staffSession.open(staffId, pin);
      if ('error' in s) return setError(t(s.error));
      const res = await supabase.rpc('add_missed_washer_load', {
        p_staff_session_id: s.id,
        p_machine_id: washerId,
        p_wash_group_id: group,
        p_started_at: new Date(started).toISOString(),
        p_is_rewash: queueItem ? queueItem.is_rewash : rewash,
        p_client_id: clientId.current,
        ...(queueItemId ? { p_queue_item_id: queueItemId } : {}),
      });
      if (res.error) {
        const code = appErrorCode(res.error);
        if (code === 'STAFF_SESSION_REQUIRED') staffSession.forget();
        return setError(
          t(fixErrorKey(code, toRpcError(res.error).detail) || errorMessageKey(res.error)),
        );
      }
      onDone(t('washerFix.added'));
    } finally {
      setBusy(false);
      setPin('');
    }
  }

  return (
    <form
      className="wf-form wf-add"
      noValidate
      autoComplete="off"
      onSubmit={(e) => void onSubmit(e)}
      aria-labelledby="wf-add-title"
    >
      <h2 id="wf-add-title">{t('washerFix.addTitle')}</h2>
      <div className="field">
        <label htmlFor="wf-washer">{t('washerFix.washer')}</label>
        <select id="wf-washer" value={washerId} onChange={(e) => setWasher(e.target.value)}>
          {(washers.data ?? []).map((w) => (
            <option key={w.id} value={w.id}>
              {names.machine(w.name)}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="wf-group">{t('washerFix.group')}</label>
        <select
          id="wf-group"
          value={group}
          onChange={(e) => {
            setGroup(e.target.value);
            setQueueChoice(undefined);
          }}
        >
          <option value="">{t('washerFix.chooseGroup')}</option>
          {(groups.data ?? []).map((g) => (
            <option key={g.id} value={g.id}>
              {localized(g.name, g.name_i18n)}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="wf-time">{t('washerFix.startedAt')}</label>
        {isOwner ? (
          <input
            id="wf-time"
            type="datetime-local"
            min={toLocalInput(windowStart ?? openedAt)}
            max={toLocalInput(openedAt)}
            value={ownerTime}
            onChange={(e) => setOwnerTime(e.target.value)}
          />
        ) : (
          <select
            id="wf-time"
            value={pickedTime ?? ''}
            onChange={(e) => setTime(Number(e.target.value))}
            aria-describedby="wf-time-hint"
          >
            {choices.map((c) => (
              <option key={c} value={c}>
                {clock(c, openedAt)}
              </option>
            ))}
          </select>
        )}
        {!isOwner && choices.length > 0 && (
          <p id="wf-time-hint" className="hint">
            {t('washerFix.timeHint', {
              from: clock(choices[choices.length - 1] ?? openedAt, openedAt),
            })}
          </p>
        )}
      </div>
      {matches.length > 0 && (
        <div className="field">
          <label htmlFor="wf-queue">{t('washerFix.queueItem')}</label>
          <select
            id="wf-queue"
            value={queueItemId}
            onChange={(e) => setQueueChoice(e.target.value)}
            aria-describedby="wf-queue-hint"
          >
            <option value="">{t('washerFix.queueNone')}</option>
            {matches.map((q) => (
              <option key={q.id} value={q.id}>
                {t('washerFix.queueOption', {
                  position: q.position,
                  name: localized(
                    q.item_name ?? q.wash_group_name,
                    q.item_name_i18n ?? q.wash_group_name_i18n,
                  ),
                })}
                {q.loads_remaining != null
                  ? ` · ${t('washerFix.queueLeft', { count: q.loads_remaining })}`
                  : ''}
                {q.is_rewash ? ` · ${t('washerFix.rewashTag')}` : ''}
              </option>
            ))}
          </select>
          <p id="wf-queue-hint" className="hint">
            {t('washerFix.queueHint')}
          </p>
        </div>
      )}
      {queueItem ? (
        <p className="hint">
          {queueItem.is_rewash
            ? t('washerFix.rewashFromQueueYes')
            : t('washerFix.rewashFromQueueNo')}
        </p>
      ) : (
        <div className="field check">
          <label>
            <input type="checkbox" checked={rewash} onChange={(e) => setRewash(e.target.checked)} />
            {t('washerFix.rewash')}
          </label>
        </div>
      )}
      <WhoAndPin
        idBase="add"
        plantId={plantId}
        staffId={staffId}
        onStaff={setStaffId}
        pin={pin}
        onPin={setPin}
        pinNeeded={pinNeeded}
      />
      <p role="alert" className="error">
        {error}
      </p>
      <div className="actions">
        <button type="submit" disabled={busy}>
          {busy ? t('washerFix.adding') : t('washerFix.confirmAdd')}
        </button>
        <button type="button" className="secondary" onClick={onCancel}>
          {t('common.cancel')}
        </button>
      </div>
    </form>
  );
}

function LoadCard({
  load,
  now,
  groupOf,
  removing,
  onRemove,
  children,
}: {
  load: RecentLoad;
  now: number;
  groupOf: (id: string) => WashGroupRow | undefined;
  removing: boolean;
  onRemove: () => void;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const names = useLocalNames();
  const clock = useClock();
  const g = groupOf(load.wash_group_id);
  const removable = canRemove(load, now);
  const preset = presetOf(load.void_reason);
  return (
    <li className={load.voided_at ? 'wf-load voided' : 'wf-load'}>
      <div className="wf-load-head">
        <span className="wf-load-what">
          <strong>{names.machine(load.machine_name)}</strong>
          <WashGroupLabel
            name={load.wash_group_name}
            nameI18n={g?.name_i18n ?? null}
            colorHex={g?.color_hex ?? null}
          />
        </span>
        <span className="mono wf-load-time">
          {t('washerFix.startedTime', { time: clock(load.started_at, now) })}
        </span>
      </div>
      <p className="wf-tags">
        {load.is_rewash && (
          <span className="status-pill info">
            <IconRewash /> {t('washerFix.rewashTag')}
          </span>
        )}
        {load.source === 'manual_correction' && (
          <span className="status-pill">{t('washerFix.addedTag')}</span>
        )}
      </p>
      {load.voided_at ? (
        <p className="wf-removed">
          <span className="status-pill danger">{t('washerFix.removedTag')}</span>{' '}
          {preset
            ? t(`washerFix.reasons.${preset}`)
            : load.void_reason === 'undo'
              ? t('washerFix.undoneReason')
              : load.void_reason}
        </p>
      ) : removable ? (
        <>
          <p className="hint">
            {t('washerFix.fixUntil', { time: clock(load.fixable_until ?? now, now) })}
          </p>
          {!removing && (
            <button type="button" className="secondary" onClick={onRemove}>
              {t('washerFix.remove')}
            </button>
          )}
        </>
      ) : (
        <p className="hint">{t('washerFix.cantChange')}</p>
      )}
      {children}
    </li>
  );
}

export function WasherFixPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const names = useLocalNames();
  const now = useNow(30_000);
  const userId = useRequiredSession().user.id;
  const who = useLayoutRole();
  const areas = useAreas();
  const washroom = pickArea(areas.data, 'washroom');
  const plantId = washroom?.plant_id;
  const washers = useWashers(washroom?.id);
  const groups = useWashGroups(plantId);
  const [params, setParams] = useSearchParams();
  const machineId = params.get('washer') ?? '';
  const loads = useRecentWasherLoads(who.isOwner || who.isManager ? plantId : undefined, machineId);
  const [adding, setAdding] = useState(params.get('add') === '1');
  const [removing, setRemoving] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const groupById = new Map((groups.data ?? []).map((g) => [g.id, g]));

  if (!who.known) return <p role="status">{t('common.loading')}</p>;
  if (!who.isOwner && !who.isManager) {
    return (
      <main className="form-page">
        <h1>{t('washerFix.title')}</h1>
        <p>{t('washerFix.staffOnly')}</p>
      </main>
    );
  }

  const done = (text: string) => {
    setAdding(false);
    setRemoving(null);
    setMsg({ ok: true, text });
    void qc.invalidateQueries({ queryKey: fixKeys.all });
    if (washroom) void qc.invalidateQueries({ queryKey: washroomKeys.board(washroom.id) });
  };

  return (
    <main className="form-page wf-page">
      <h1>{t('washerFix.title')}</h1>
      <p className="hint">{who.isOwner ? t('washerFix.introOwner') : t('washerFix.intro')}</p>
      <div role="status" aria-live="polite">
        {msg && <p className={msg.ok ? 'notice' : 'error'}>{msg.text}</p>}
      </div>
      <div className="field">
        <label htmlFor="wf-filter">{t('washerFix.showFor')}</label>
        <select
          id="wf-filter"
          value={machineId}
          onChange={(e) =>
            setParams(e.target.value ? { washer: e.target.value } : {}, { replace: true })
          }
        >
          <option value="">{t('washerFix.allWashers')}</option>
          {(washers.data ?? []).map((w) => (
            <option key={w.id} value={w.id}>
              {names.machine(w.name)}
            </option>
          ))}
        </select>
      </div>
      {!adding && (
        <button
          type="button"
          className="wf-add-button"
          onClick={() => {
            setMsg(null);
            setRemoving(null);
            setAdding(true);
          }}
        >
          {t('washerFix.addButton')}
        </button>
      )}
      {adding && plantId && washroom && (
        <AddForm
          plantId={plantId}
          areaId={washroom.id}
          userId={userId}
          isOwner={who.isOwner}
          machineId={machineId}
          onDone={done}
          onCancel={() => setAdding(false)}
        />
      )}

      <h2>{t('washerFix.listTitle')}</h2>
      {loads.isPending && <p role="status">{t('common.loading')}</p>}
      {loads.isError && (
        <div role="alert">
          <p className="error">{t(errorMessageKey(loads.error))}</p>
          <button type="button" onClick={() => void loads.refetch()}>
            {t('common.tryAgain')}
          </button>
        </div>
      )}
      {!who.isOwner && <p className="hint">{t('washerFix.othersHidden')}</p>}
      {loads.data && loads.data.length === 0 && <p>{t('washerFix.none')}</p>}
      {loads.data && loads.data.length > 0 && (
        <ul className="wf-list">
          {loads.data.map((l) => (
            <LoadCard
              key={l.id}
              load={l}
              now={now}
              groupOf={(id) => groupById.get(id)}
              removing={removing === l.id}
              onRemove={() => {
                setMsg(null);
                setAdding(false);
                setRemoving(l.id);
              }}
            >
              {removing === l.id && plantId && canRemove(l, now) && (
                <RemoveForm
                  load={l}
                  plantId={plantId}
                  userId={userId}
                  onDone={done}
                  onCancel={() => setRemoving(null)}
                />
              )}
            </LoadCard>
          ))}
        </ul>
      )}
      <p>
        <Link className="button-link secondary" to="/control/washers">
          {t('washerFix.backToBoard')}
        </Link>
      </p>
    </main>
  );
}
