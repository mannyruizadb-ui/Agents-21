import { useCallback, useRef, type ReactNode } from 'react';
import { NavLink } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { TabId } from '../../features/home/layout';
import { useLayoutRole, useMyLayout } from '../../features/home/layoutData';
import { useTabInfo } from '../../features/home/useTabInfo';
import { useLoadOutBoard } from '../../features/loadout/loadOutData';
import { useTasks } from '../../features/tasks/tasksData';
import { IconHome, IconMenu } from '../../features/washroom/Icons';
import { useQueue } from '../../features/washroom/washroomData';
import './appnav.css';

// Bottom nav: Home · 3 tabs · More. The owner picks the 3 middle tabs per role in Setup → Screen
// layout (owner 2026-12-25); defaults in src/features/home/layout.ts (owner: Washers · Queue ·
// Load-out; managers: Finished goods · Estimates · Load-out). Count badges where data exists. Every
// tab shows an icon AND its word; the badge number is part of the link's name.
// At very large text (or zoom) five tabs don't fit on one row, so the 2nd and 3rd middle tabs drop
// out (they stay in More) and the bar keeps three tabs on one row: Home · first tab · More.

function Tab({
  to,
  icon,
  label,
  badge,
  optional = false,
}: {
  to: string;
  icon: ReactNode;
  label: string;
  badge?: number;
  /** Hidden when the text is too big for five tabs on one row; the screen stays in More. */
  optional?: boolean;
}) {
  const base = optional ? 'nav-tab nav-tab-optional' : 'nav-tab';
  return (
    <NavLink
      to={to}
      end={to === '/control'}
      className={({ isActive }) => (isActive ? `${base} active` : base)}
    >
      <span className="nav-icon" aria-hidden="true">
        {icon}
        {badge ? <span className="nav-badge">{badge > 99 ? '99+' : badge}</span> : null}
      </span>
      <span className="nav-label">{label}</span>
      {badge ? <span className="visually-hidden"> ({badge})</span> : null}
    </NavLink>
  );
}

/**
 * Keeps --nav-h equal to the nav's real height: it grows when the tabs wrap at large text, and
 * everything that must clear the nav (page padding, the estimates save bar) reads that variable.
 */
function useNavHeight() {
  const observer = useRef<ResizeObserver | null>(null);
  return useCallback((nav: HTMLElement | null) => {
    observer.current?.disconnect();
    const root = document.documentElement;
    if (!nav || typeof ResizeObserver === 'undefined') {
      root.style.removeProperty('--nav-h');
      return;
    }
    observer.current = new ResizeObserver(() => {
      root.style.setProperty('--nav-h', `${Math.ceil(nav.getBoundingClientRect().height)}px`);
    });
    observer.current.observe(nav);
  }, []);
}

export function AppNav() {
  const { t } = useTranslation();
  const navRef = useNavHeight();
  const who = useLayoutRole();
  const { layout, ready } = useMyLayout(who.plantId, who.role, who.known);
  const tab = useTabInfo();

  const queue = useQueue(who.washroomId);
  const board = useLoadOutBoard(who.plantId);
  const tasks = useTasks(who.isOwner || who.isManager ? who.plantId : undefined, false);
  const badges: Partial<Record<TabId, number>> = {
    queue: queue.data?.length ?? 0,
    loadOut: (board.data?.routes ?? []).filter((r) => !r.loaded && r.lines.length > 0).length,
    tasks: (tasks.data ?? []).filter((x) => !x.done_at).length,
  };

  return (
    <nav ref={navRef} className="app-nav" aria-label={t('nav.label')}>
      <Tab to="/control" icon={<IconHome size="26" />} label={t('nav.home')} />
      {/* The owner's layout for this role (Setup → Screen layout). Wait for it, so the tabs never
          show one set and then swap. At very large text only the first one stays (the rest are in
          More): Home · first tab · More. */}
      {ready &&
        layout.tabs.map((id, i) => {
          const info = tab(id);
          return (
            <Tab
              key={id}
              to={info.to}
              icon={info.icon('26')}
              label={info.label}
              badge={badges[id]}
              optional={i > 0}
            />
          );
        })}
      <Tab to="/control/more" icon={<IconMenu size="26" />} label={t('nav.more')} />
    </nav>
  );
}
