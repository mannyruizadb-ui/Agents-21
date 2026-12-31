import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { useRequiredSession } from '../../app/auth/sessionContext';
import { useLocalNames } from '../../lib/seededNames';
import { userStore } from '../../lib/scopedStore';
import { supabase } from '../../lib/supabase';
import { useNow } from '../../lib/useNow';
import { IconRewash, IconWarning } from './Icons';
import { errorMessageKey, toRpcError } from './rpcError';
import { WashGroupLabel } from './WashGroupLabel';
import { useLocalizedName } from './localizedName';
import { useMyRoles } from './useMyRoles';
import { ackAlarm } from './tapAlarms';
import { useTapSync } from './useTapSync';
import {
  canRemove,
  defaultChoice,
  fixErrorKey,
  inAnyShift,
  managerTimeChoices,
  ownerTimeOk,
  ownerWindowStart,
  pickedQueueItem,
  queueMatches,
  REASON_MAX,
  reasonToSend,
  reasonView,
  REMOVE_REASONS,
  toLocalInput,
  type FixAction,
  type RemoveReason,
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
// one that was never tapped. No PIN: the signed-in account (shared plant iPad included) is the
// attribution, and no name is ever shown (L7). Managers (owner 2026-12-26/31, "Lock washers too"):
// only loads of a washroom shift that is running now and that they are set to in People
// (get_my_fix_shifts), whoever tapped them; locked at shift end. A manager with no such shift is
// told the owner fixes it. The owner: the last 30 days. The server decides; this screen only offers
// what it would accept. Online only: a correction is never stored on the phone.
//
// Links in: ?washer=<machine id> filters the list; ?add=1 opens "Add a missed load"; with it,
// &at=<ISO time> preselects the start time and &tap=<client id> hides that tap's alarm once added.

type Msg = { ok: boolean; text: string } | null;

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

/** The refusal in plain words: the fix-specific wording first, then the shared one. */
function useFixError() {
  const { t } = useTranslation();
  return (action: FixAction, e: unknown, isOwner: boolean) => {
    const err = toRpcError(e);
    return t(fixErrorKey(action, err.code, err.detail, isOwner) ?? errorMessageKey(e));
  };
}

function RemoveForm({
  load,
  isOwner,
  onDone,
  onCancel,
}: {
  load: RecentLoad;
  isOwner: boolean;
  onDone: (text: string) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const fixError = useFixError();
  const [reason, setReason] = useState<RemoveReason | null>(null);
  const [other, setOther] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!reason) return setError(t('washerFix.errors.reason'));
    const text = reasonToSend(reason, other);
    if (!text) return setError(t('washerFix.errors.otherText', { max: REASON_MAX }));
    setBusy(true);
    setError('');
    try {
      const res = await supabase.rpc('void_washer_load', { p_cycle_id: load.id, p_reason: text });
      if (res.error) return setError(fixError('remove', res.error, isOwner));
      onDone(t('washerFix.removed'));
    } catch (err) {
      setError(fixError('remove', err, isOwner));
    } finally {
      setBusy(false);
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
              onChange={() => {
                setReason(r);
                setError('');
              }}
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
      <p role="alert" className="error">
        {error}
      </p>
      <div className="actions wf-actions">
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
  isOwner,
  initialWasher,
  initialAt,
  onDone,
  onCancel,
}: {
  plantId: string;
  areaId: string;
  isOwner: boolean;
  initialWasher: string;
  /** A missed tap's time (epoch ms), from the late-tap alarm. */
  initialAt: number | null;
  onDone: (text: string) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const names = useLocalNames();
  const localized = useLocalizedName();
  const clock = useClock();
  const fixError = useFixError();
  const washers = useWashers(areaId);
  const groups = useWashGroups(plantId);
  const queue = useQueue(areaId);
  const shifts = useFixShifts(isOwner ? undefined : areaId);
  const [openedAt] = useState(() => Date.now());
  const perShift = isOwner ? [] : managerTimeChoices(shifts.data ?? [], openedAt);
  const allChoices = perShift.flatMap((s) => s.times);

  const [washer, setWasher] = useState(initialWasher);
  const [group, setGroup] = useState('');
  const [time, setTime] = useState<number | null>(null);
  const [ownerTime, setOwnerTime] = useState(() =>
    toLocalInput(
      initialAt !== null && ownerTimeOk(initialAt, openedAt) ? initialAt : openedAt - 10 * 60_000,
    ),
  );
  const [rewash, setRewash] = useState(false);
  // undefined = not touched: one open match is preselected (and shown), otherwise none.
  const [queueChoice, setQueueChoice] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Generated before the first attempt, so a retry after a lost answer never adds the load twice.
  const clientId = useRef(crypto.randomUUID());

  const washerOk = (washers.data ?? []).some((w) => w.id === washer);
  const pickedTime = time ?? defaultChoice(allChoices, openedAt, initialAt ?? undefined);
  const matches = queueMatches(queue.data ?? [], group);
  const queueItemId = pickedQueueItem(matches, queueChoice);
  const queueItem = matches.find((q) => q.id === queueItemId);

  if (!isOwner && shifts.isPending) return <p role="status">{t('common.loading')}</p>;
  if (!isOwner && shifts.isError) {
    return (
      <div className="wf-form" role="alert">
        <p className="error">{t(errorMessageKey(shifts.error))}</p>
        <div className="actions wf-actions">
          <button type="button" onClick={() => void shifts.refetch()}>
            {t('common.tryAgain')}
          </button>
          <button type="button" className="secondary" onClick={onCancel}>
            {t('common.cancel')}
          </button>
        </div>
      </div>
    );
  }
  // A manager with no running shift of their own, or a missed tap from outside it: the owner's.
  const tapOutside = !isOwner && initialAt !== null && !inAnyShift(shifts.data ?? [], initialAt);
  if (!isOwner && (allChoices.length === 0 || tapOutside)) {
    return (
      <div className="wf-form">
        <p className="notice">
          <IconWarning />{' '}
          {allChoices.length === 0 ? t('washerFix.notOnShift') : t('washerFix.tapNotInShift')}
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
      if (!ownerTimeOk(started)) return setError(t('washerFix.errors.ownerTime'));
    }
    if (!washerOk) return setError(t('washerFix.errors.washer'));
    if (!group) return setError(t('washerFix.errors.group'));
    if (started === null) return setError(t('washerFix.errors.time'));
    setBusy(true);
    setError('');
    try {
      const res = await supabase.rpc('add_missed_washer_load', {
        p_machine_id: washer,
        p_wash_group_id: group,
        p_started_at: new Date(started).toISOString(),
        p_is_rewash: queueItem ? queueItem.is_rewash : rewash,
        p_client_id: clientId.current,
        ...(queueItemId ? { p_queue_item_id: queueItemId } : {}),
      });
      if (res.error) {
        const err = toRpcError(res.error);
        if (err.code === 'VALIDATION_FAILED' && err.detail?.startsWith('queue_item_id')) {
          // The item finished meanwhile: refresh the picker and leave nothing picked.
          setQueueChoice('');
          void qc.invalidateQueries({ queryKey: washroomKeys.queue(areaId) });
        }
        // A refused save is not stored: the next try is a new load.
        if (err.code !== null) clientId.current = crypto.randomUUID();
        return setError(fixError('add', res.error, isOwner));
      }
      onDone(res.data?.duplicate ? t('washerFix.addedAlready') : t('washerFix.added'));
    } catch (err) {
      setError(fixError('add', err, isOwner));
    } finally {
      setBusy(false);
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
        <select
          id="wf-washer"
          value={washerOk ? washer : ''}
          onChange={(e) => setWasher(e.target.value)}
        >
          <option value="">{t('washerFix.chooseWasher')}</option>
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
            min={toLocalInput(ownerWindowStart(openedAt))}
            max={toLocalInput(openedAt)}
            value={ownerTime}
            onChange={(e) => setOwnerTime(e.target.value)}
            aria-describedby="wf-time-hint"
          />
        ) : (
          <select
            id="wf-time"
            value={pickedTime ?? ''}
            onChange={(e) => setTime(Number(e.target.value))}
            aria-describedby="wf-time-hint"
          >
            {perShift.map(({ shift, times }) => (
              <optgroup
                key={shift.id}
                label={t('washerFix.shiftRunning', { from: clock(shift.starts_at, openedAt) })}
              >
                {times.map((c) => (
                  <option key={c} value={c}>
                    {clock(c, openedAt)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        )}
        <p id="wf-time-hint" className="hint">
          {isOwner ? t('washerFix.ownerTimeHint') : t('washerFix.timeHint')}
        </p>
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
      <p role="alert" className="error">
        {error}
      </p>
      <div className="actions wf-actions">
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
  group,
  removing,
  onRemove,
  children,
}: {
  load: RecentLoad;
  now: number;
  group: WashGroupRow | undefined;
  removing: boolean;
  onRemove: () => void;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const names = useLocalNames();
  const clock = useClock();
  const removable = canRemove(load, now);
  const why = reasonView(load.void_reason);
  return (
    <li className={load.voided_at ? 'wf-load voided' : 'wf-load'}>
      <div className="wf-load-head">
        <span className="wf-load-what">
          <strong>{names.machine(load.machine_name)}</strong>
          <WashGroupLabel
            name={load.wash_group_name}
            nameI18n={group?.name_i18n ?? null}
            colorHex={group?.color_hex ?? null}
            colorHex2={group?.color_hex_2 ?? null}
          />
        </span>
        <span className="mono wf-load-time">
          {t('washerFix.startedTime', { time: clock(load.started_at, now) })}
        </span>
      </div>
      {(load.is_rewash || load.source === 'manual_correction') && (
        <p className="wf-tags">
          {load.is_rewash && (
            <span className="status-pill info">
              <IconRewash /> {t('washerFix.rewashTag')}
            </span>
          )}
          {load.source === 'manual_correction' && (
            <span className="status-pill idle">{t('washerFix.addedTag')}</span>
          )}
        </p>
      )}
      {load.voided_at ? (
        <p className="wf-removed">
          <span className="status-pill danger">{t('washerFix.removedTag')}</span>{' '}
          {why?.kind === 'preset'
            ? t(`washerFix.reasons.${why.key}`)
            : why?.kind === 'undo'
              ? t('washerFix.undoneReason')
              : why?.text}
        </p>
      ) : removable ? (
        <>
          <p className="hint">
            {t('washerFix.fixUntil', { time: clock(load.fixable_until ?? now, now) })}
          </p>
          {!removing && (
            <button type="button" className="secondary wf-remove" onClick={onRemove}>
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
  const areas = useAreas();
  const washroom = pickArea(areas.data, 'washroom');
  const plantId = washroom?.plant_id;
  const myRoles = useMyRoles(userId);
  const roles = myRoles.rolesFor(plantId);
  const isOwner = roles.has('owner');
  const canFix = isOwner || roles.has('manager');
  const washers = useWashers(washroom?.id);
  const groups = useWashGroups(plantId);
  const taps = useTapSync();
  const [params, setParams] = useSearchParams();
  const machineId = params.get('washer') ?? '';
  const atParam = Date.parse(params.get('at') ?? '');
  const tapId = params.get('tap');
  const loads = useRecentWasherLoads(canFix ? plantId : undefined, machineId);
  // Same query (and cache) as the add form's: is this manager on a running shift of their own?
  const fixShifts = useFixShifts(canFix && !isOwner ? washroom?.id : undefined);
  const managerLocked = !isOwner && fixShifts.isSuccess && fixShifts.data.length === 0;
  const [adding, setAdding] = useState(params.get('add') === '1');
  const [removing, setRemoving] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const groupById = new Map((groups.data ?? []).map((g) => [g.id, g]));

  if (areas.isPending || (plantId && myRoles.isPending)) {
    return <p role="status">{t('common.loading')}</p>;
  }
  if (!washroom) {
    return (
      <main className="form-page">
        <h1>{t('washerFix.title')}</h1>
        <p>{t('washroom.noWashroom')}</p>
      </main>
    );
  }
  if (!canFix) {
    return (
      <main className="form-page">
        <h1>{t('washerFix.title')}</h1>
        <p className="notice">{t('washerFix.staffOnly')}</p>
      </main>
    );
  }

  const done = (text: string) => {
    setAdding(false);
    setRemoving(null);
    setMsg({ ok: true, text });
    if (tapId) {
      // The late-tap alarm that led here is answered: hide it (the refused tap itself stays listed).
      const ids = [...taps.pending.map((p) => p.clientId), ...taps.rejected.map((r) => r.clientId)];
      ackAlarm(userStore(userId), tapId, ids);
    }
    const next = new URLSearchParams(params);
    for (const k of ['add', 'at', 'tap']) next.delete(k);
    setParams(next, { replace: true });
    void qc.invalidateQueries({ queryKey: fixKeys.all });
    void qc.invalidateQueries({ queryKey: washroomKeys.board(washroom.id) });
    void qc.invalidateQueries({ queryKey: washroomKeys.queue(washroom.id) });
    void qc.invalidateQueries({ queryKey: ['wash-group-pace'] });
  };

  return (
    <main className="form-page wf-page">
      <h1>{t('washerFix.title')}</h1>
      <p className="hint">{isOwner ? t('washerFix.introOwner') : t('washerFix.intro')}</p>
      <div role="status" aria-live="polite">
        {msg && <p className={msg.ok ? 'notice' : 'error'}>{msg.text}</p>}
      </div>
      {managerLocked && (
        <p className="notice">
          <IconWarning /> {t('washerFix.notOnShift')}
        </p>
      )}
      {!adding && !managerLocked && (
        <button
          type="button"
          className="wf-add-button"
          onClick={() => {
            setMsg(null);
            setRemoving(null);
            setAdding(true);
          }}
        >
          + {t('washerFix.addButton')}
        </button>
      )}
      {adding && !managerLocked && plantId && (
        <AddForm
          plantId={plantId}
          areaId={washroom.id}
          isOwner={isOwner}
          initialWasher={machineId}
          initialAt={Number.isNaN(atParam) ? null : atParam}
          onDone={done}
          onCancel={() => setAdding(false)}
        />
      )}
      <h2>{t('washerFix.listTitle')}</h2>
      <div className="field">
        <label htmlFor="wf-filter">{t('washerFix.showFor')}</label>
        <select
          id="wf-filter"
          value={machineId}
          onChange={(e) => {
            const next = new URLSearchParams(params);
            if (e.target.value) next.set('washer', e.target.value);
            else next.delete('washer');
            setParams(next, { replace: true });
          }}
        >
          <option value="">{t('washerFix.allWashers')}</option>
          {(washers.data ?? []).map((w) => (
            <option key={w.id} value={w.id}>
              {names.machine(w.name)}
            </option>
          ))}
        </select>
      </div>
      {loads.isPending && <p role="status">{t('common.loading')}</p>}
      {loads.isError && (
        <div role="alert">
          <p className="error">{t(errorMessageKey(loads.error))}</p>
          <button type="button" onClick={() => void loads.refetch()}>
            {t('common.tryAgain')}
          </button>
        </div>
      )}
      {loads.data && loads.data.length === 0 && (
        <p className="notice">{machineId ? t('washerFix.noneForWasher') : t('washerFix.none')}</p>
      )}
      {loads.data && loads.data.length > 0 && (
        <ul className="wf-list">
          {loads.data.map((l) => (
            <LoadCard
              key={l.id}
              load={l}
              now={now}
              group={groupById.get(l.wash_group_id)}
              removing={removing === l.id}
              onRemove={() => {
                setMsg(null);
                setAdding(false);
                setRemoving(l.id);
              }}
            >
              {removing === l.id && canRemove(l, now) && (
                <RemoveForm
                  load={l}
                  isOwner={isOwner}
                  onDone={done}
                  onCancel={() => setRemoving(null)}
                />
              )}
            </LoadCard>
          ))}
        </ul>
      )}
    </main>
  );
}
