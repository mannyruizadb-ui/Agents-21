import { useState, type ReactNode } from 'react';
import { useBlocker } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { IconFolded } from '../finished-goods/IconFolded';
import {
  addableTiles,
  addTile,
  allowedTabs,
  defaultLayout,
  LAYOUT_ROLES,
  layoutProblem,
  moveTile,
  moveTileTo,
  removeTile,
  sameLayout,
  setTab,
  setTileSize,
  type LayoutRole,
  type RoleLayout,
  type TabId,
  type TileId,
  type TileSpec,
} from '../home/layout';
import { useLayoutRole, useRoleLayouts, useSaveRoleLayout } from '../home/layoutData';
import { useTabInfo } from '../home/useTabInfo';
import { useTileLabel } from '../home/useTileLabel';
import {
  IconBell,
  IconBins,
  IconDown,
  IconHome,
  IconMachineDown,
  IconMenu,
  IconQueue,
  IconTasks,
  IconTruck,
  IconUp,
  IconWasher,
} from '../washroom/Icons';
import { errorMessageKey } from '../washroom/rpcError';
import '../../lib/forms.css';
import './setup.css';
import './layout.css';

// Setup → Screen layout (owner 2026-12-25: "customizable … like how you can move and resize
// widgets"). The owner picks a role, then that role's Home tiles (add / remove, drag or ↑↓ to
// reorder, Small = half width / Wide = full width) and the 3 middle bottom-bar tabs (Home and More
// are fixed). A phone-size preview shows the result. Nothing changes until Save; "Reset to default"
// puts the built-in layout back in the editor. Drag needs the handle (so the page still scrolls on
// a phone); every drag has ↑↓ buttons and keyboard dragging too.

function TileIcon({ id }: { id: TileId }) {
  switch (id) {
    case 'washers':
      return <IconWasher />;
    case 'machinesDown':
      return <IconMachineDown />;
    case 'nextTruck':
      return <IconTruck />;
    case 'tasks':
      return <IconTasks />;
    case 'dirtyWork':
      return <IconBins />;
    case 'finishedGoods':
      return <IconFolded />;
    case 'queue':
      return <IconQueue />;
    case 'alerts':
      return <IconBell />;
  }
}

function IconGrip() {
  return (
    <svg width="1.25em" height="1.25em" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {[6, 12, 18].flatMap((y) =>
        [9, 15].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.8" fill="currentColor" />),
      )}
    </svg>
  );
}

function TileRow({
  tile,
  index,
  count,
  name,
  onChange,
}: {
  tile: TileSpec;
  index: number;
  count: number;
  name: string;
  onChange: (op: 'up' | 'down' | 'remove' | 'small' | 'wide') => void;
}) {
  const { t } = useTranslation();
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: tile.id });
  const style = { transform: CSS.Transform.toString(transform), transition };
  const dragLabel = t('layout.drag', { name });
  return (
    <li ref={setNodeRef} style={style} className={isDragging ? 'lay-tile dragging' : 'lay-tile'}>
      <div className="lay-tile-top">
        <button
          type="button"
          ref={setActivatorNodeRef}
          className="secondary lay-handle"
          aria-label={dragLabel}
          title={dragLabel}
          {...attributes}
          {...listeners}
        >
          <IconGrip />
        </button>
        <span className="lay-name">
          <span className="lay-pos mono">{index + 1}</span>
          <span aria-hidden="true" className="lay-name-icon">
            <TileIcon id={tile.id} />
          </span>
          {name}
        </span>
        <button
          type="button"
          className="secondary lay-remove"
          disabled={count === 1}
          onClick={() => onChange('remove')}
        >
          {t('layout.remove')}
          <span className="visually-hidden"> {name}</span>
        </button>
      </div>
      <div className="lay-tile-ctl">
        <div className="lay-size" role="group" aria-label={t('layout.sizeOf', { name })}>
          <button
            type="button"
            className={tile.size === 'small' ? undefined : 'secondary'}
            aria-pressed={tile.size === 'small'}
            onClick={() => onChange('small')}
          >
            {t('layout.small')}
          </button>
          <button
            type="button"
            className={tile.size === 'wide' ? undefined : 'secondary'}
            aria-pressed={tile.size === 'wide'}
            onClick={() => onChange('wide')}
          >
            {t('layout.wide')}
          </button>
        </div>
        <span className="lay-move">
          <button
            type="button"
            className="secondary"
            disabled={index === 0}
            aria-label={t('home.moveUp', { name })}
            title={t('home.moveUp', { name })}
            onClick={() => onChange('up')}
          >
            <IconUp />
          </button>
          <button
            type="button"
            className="secondary"
            disabled={index === count - 1}
            aria-label={t('home.moveDown', { name })}
            title={t('home.moveDown', { name })}
            onClick={() => onChange('down')}
          >
            <IconDown />
          </button>
        </span>
      </div>
    </li>
  );
}

/** A phone-size picture of the role's Home and bottom bar (not live data; nothing to tap). */
function Preview({ layout, role }: { layout: RoleLayout; role: LayoutRole }) {
  const { t } = useTranslation();
  const label = useTileLabel();
  const tab = useTabInfo();
  const bar: { key: string; label: string; icon: ReactNode; optional: boolean }[] = [
    { key: 'home', label: t('nav.home'), icon: <IconHome size="22" />, optional: false },
    ...layout.tabs.map((id, i) => ({
      key: id,
      label: tab(id).label,
      icon: tab(id).icon('22'),
      optional: i > 0,
    })),
    { key: 'more', label: t('nav.more'), icon: <IconMenu size="22" />, optional: false },
  ];
  return (
    <figure className="lay-preview" aria-labelledby="lay-preview-cap">
      <figcaption id="lay-preview-cap">
        {t('layout.previewTitle', { role: t(`roles.${role}`) })}
      </figcaption>
      <div className="lay-phone">
        <p className="lay-phone-title head">{t('home.title')}</p>
        <div className="lay-phone-grid-wrap">
          <ul className="lay-phone-grid">
            {layout.tiles.map((tile) => (
              <li key={tile.id} className={tile.size === 'wide' ? 'wide' : undefined}>
                <span aria-hidden="true">
                  <TileIcon id={tile.id} />
                </span>
                {label(tile.id, role === 'owner')}
              </li>
            ))}
          </ul>
        </div>
        <ul className="lay-phone-bar">
          {bar.map((b) => (
            <li key={b.key} className={b.optional ? 'optional' : undefined}>
              <span aria-hidden="true">{b.icon}</span>
              {b.label}
            </li>
          ))}
        </ul>
      </div>
    </figure>
  );
}

function TabSlots({
  layout,
  role,
  onChange,
}: {
  layout: RoleLayout;
  role: LayoutRole;
  onChange: (l: RoleLayout) => void;
}) {
  const { t } = useTranslation();
  const tab = useTabInfo();
  const allowed = allowedTabs(role);
  if (allowed.length === 3) {
    return (
      <>
        <p className="hint">{t('layout.tabsFixed')}</p>
        <ol className="lay-bar-list">
          <li>{t('nav.home')}</li>
          {layout.tabs.map((id) => (
            <li key={id}>{tab(id).label}</li>
          ))}
          <li>{t('nav.more')}</li>
        </ol>
      </>
    );
  }
  return (
    <>
      <p className="hint">{t('layout.tabsHint')}</p>
      <ol className="lay-bar-list">
        <li>
          {t('nav.home')} <span className="lay-fixed">{t('layout.fixed')}</span>
        </li>
        {([0, 1, 2] as const).map((slot) => (
          <li key={slot}>
            <label htmlFor={`lay-tab-${slot}`}>{t('layout.tabSlot', { n: slot + 1 })}</label>
            <select
              id={`lay-tab-${slot}`}
              value={layout.tabs[slot]}
              onChange={(e) => onChange(setTab(layout, role, slot, e.target.value as TabId))}
            >
              {allowed.map((id) => (
                <option key={id} value={id}>
                  {tab(id).label}
                </option>
              ))}
            </select>
          </li>
        ))}
        <li>
          {t('nav.more')} <span className="lay-fixed">{t('layout.fixed')}</span>
        </li>
      </ol>
      <p className="hint">{t('layout.bigTextHint', { tab: tab(layout.tabs[0]).label })}</p>
    </>
  );
}

export function SetupLayoutPage() {
  const { t } = useTranslation();
  const who = useLayoutRole();
  const saved = useRoleLayouts(who.plantId, who.isOwner);
  const save = useSaveRoleLayout(who.plantId);
  const label = useTileLabel();
  const [role, setRole] = useState<LayoutRole>('manager');
  const [drafts, setDrafts] = useState<Partial<Record<LayoutRole, RoleLayout>>>({});
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const anyDirty = LAYOUT_ROLES.some((r) => {
    const d = drafts[r];
    const s = saved.data?.[r];
    return !!d && !!s && !sameLayout(d, s);
  });
  // Leaving with changes not saved asks first (they would be lost without a word otherwise).
  const blocker = useBlocker(anyDirty);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  if (!who.known && who.areasPending) return <p role="status">{t('common.loading')}</p>;
  if (who.known && !who.isOwner) {
    return (
      <main className="form-page">
        <h1>{t('layout.title')}</h1>
        <p>{t('setup.ownerOnly')}</p>
      </main>
    );
  }

  const base = saved.data?.[role];
  const layout = drafts[role] ?? base;
  const dirty = (r: LayoutRole) => {
    const d = drafts[r];
    const s = saved.data?.[r];
    return !!d && !!s && !sameLayout(d, s);
  };
  const name = (id: TileId) => label(id, role === 'owner');
  const change = (next: RoleLayout) => {
    setDrafts((d) => ({ ...d, [role]: next }));
    setMessage(null);
  };
  const tileName = (id: unknown) => (typeof id === 'string' ? name(id as TileId) : '');
  const position = (id: unknown) => (layout?.tiles.findIndex((x) => x.id === id) ?? 0) + 1;
  const announcements: Announcements = {
    onDragStart: ({ active }) => t('layout.dnd.start', { name: tileName(active.id) }),
    onDragOver: ({ active, over }) =>
      over ? t('layout.dnd.over', { name: tileName(active.id), n: position(over.id) }) : undefined,
    onDragEnd: ({ active, over }) =>
      over ? t('layout.dnd.end', { name: tileName(active.id), n: position(over.id) }) : undefined,
    onDragCancel: ({ active }) => t('layout.dnd.cancel', { name: tileName(active.id) }),
  };

  function onDragEnd(e: DragEndEvent) {
    if (!layout || !e.over) return;
    const from = layout.tiles.findIndex((x) => x.id === e.active.id);
    const to = layout.tiles.findIndex((x) => x.id === e.over?.id);
    change(moveTileTo(layout, from, to));
  }

  function onSave() {
    if (!layout) return;
    if (layoutProblem(layout)) return setMessage({ ok: false, text: t('layout.needOneTile') });
    save.mutate(
      { role, layout },
      {
        onSuccess: () => {
          setDrafts((d) => ({ ...d, [role]: undefined }));
          setMessage({ ok: true, text: t('layout.saved', { role: t(`roles.${role}`) }) });
        },
        onError: (e) => setMessage({ ok: false, text: t(errorMessageKey(e)) }),
      },
    );
  }

  return (
    <main className="form-page lay-page">
      <h1>{t('layout.title')}</h1>
      <p className="hint">{t('layout.intro')}</p>

      {blocker.state === 'blocked' && (
        <section className="lay-leave" role="alertdialog" aria-labelledby="lay-leave-title">
          <h2 id="lay-leave-title" tabIndex={-1} ref={(el) => el?.focus()}>
            {t('layout.leaveTitle')}
          </h2>
          <div className="actions">
            <button type="button" onClick={() => blocker.reset()}>
              {t('layout.stay')}
            </button>
            <button type="button" className="secondary" onClick={() => blocker.proceed()}>
              {t('layout.leave')}
            </button>
          </div>
        </section>
      )}

      <div className="lay-roles" role="group" aria-labelledby="lay-roles-label">
        <p id="lay-roles-label" className="lay-label">
          {t('layout.whoLabel')}
        </p>
        <div className="actions">
          {LAYOUT_ROLES.map((r) => (
            <button
              key={r}
              type="button"
              className={r === role ? undefined : 'secondary'}
              aria-pressed={r === role}
              onClick={() => {
                setRole(r);
                setMessage(null);
              }}
            >
              {t(`roles.${r}`)}
              {dirty(r) && ` · ${t('layout.notSavedShort')}`}
            </button>
          ))}
        </div>
      </div>

      {saved.isPending && <p role="status">{t('common.loading')}</p>}
      {saved.isError && (
        <div role="alert">
          <p className="error">{t(errorMessageKey(saved.error))}</p>
          <button type="button" onClick={() => void saved.refetch()}>
            {t('common.tryAgain')}
          </button>
        </div>
      )}

      {layout && (
        <>
          <section aria-labelledby="lay-tiles-title">
            <h2 id="lay-tiles-title">{t('layout.tilesTitle')}</h2>
            <p className="hint">{t('layout.tilesHint')}</p>
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={onDragEnd}
              accessibility={{
                announcements,
                screenReaderInstructions: { draggable: t('layout.dnd.instructions') },
              }}
            >
              <SortableContext
                items={layout.tiles.map((x) => x.id)}
                strategy={verticalListSortingStrategy}
              >
                <ol className="lay-tiles">
                  {layout.tiles.map((tile, i) => (
                    <TileRow
                      key={tile.id}
                      tile={tile}
                      index={i}
                      count={layout.tiles.length}
                      name={name(tile.id)}
                      onChange={(op) =>
                        change(
                          op === 'up'
                            ? moveTile(layout, tile.id, -1)
                            : op === 'down'
                              ? moveTile(layout, tile.id, 1)
                              : op === 'remove'
                                ? removeTile(layout, tile.id)
                                : setTileSize(layout, tile.id, op),
                        )
                      }
                    />
                  ))}
                </ol>
              </SortableContext>
            </DndContext>
            {addableTiles(layout, role).length > 0 && (
              <div className="lay-add">
                <h3>{t('layout.addTitle')}</h3>
                <ul className="lay-add-list">
                  {addableTiles(layout, role).map((id) => (
                    <li key={id}>
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => change(addTile(layout, role, id))}
                      >
                        <span aria-hidden="true">
                          <TileIcon id={id} />
                        </span>
                        {t('layout.add', { name: name(id) })}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <section aria-labelledby="lay-bar-title">
            <h2 id="lay-bar-title">{t('layout.barTitle')}</h2>
            <TabSlots layout={layout} role={role} onChange={change} />
          </section>

          <Preview layout={layout} role={role} />

          <div className="lay-save">
            <p role="status" aria-live="polite" className="lay-status">
              {message ? (
                <span className={message.ok ? 'notice' : 'error'}>{message.text}</span>
              ) : dirty(role) ? (
                <span className="lay-unsaved">{t('layout.notSaved')}</span>
              ) : null}
            </p>
            <div className="actions">
              <button type="button" disabled={save.isPending || !dirty(role)} onClick={onSave}>
                {save.isPending ? t('layout.saving') : t('layout.save')}
              </button>
              <button
                type="button"
                className="secondary"
                disabled={save.isPending || sameLayout(layout, defaultLayout(role))}
                onClick={() => {
                  change(defaultLayout(role));
                  setMessage({ ok: true, text: t('layout.resetDone') });
                }}
              >
                {t('layout.reset')}
              </button>
            </div>
          </div>
        </>
      )}
    </main>
  );
}
