import { useCallback, useRef, type ReactNode } from 'react';
import { NavLink } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useRequiredSession } from '../auth/sessionContext';
import { useLoadOutBoard } from '../../features/loadout/loadOutData';
import {
  IconBins,
  IconHome,
  IconMenu,
  IconQueue,
  IconTruck,
  IconWasher,
} from '../../features/washroom/Icons';
import { useMyRoles } from '../../features/washroom/useMyRoles';
import { pickArea, useAreas, useQueue } from '../../features/washroom/washroomData';
import './appnav.css';

// Bottom nav (owner 2026-11-06, round 2), per role, with count badges where data exists:
//   owner and others: Home · Washers · Queue · Load-out · More
//   managers:         Home · Washers · Estimates · Load-out · More
// Alerts moved to the bell on Home; tasks are a Home tile and a More tile. Every tab shows an icon
// AND its word; the badge number is part of the link's name.
// At very large text (or zoom) five tabs don't fit on one row, so Washers and Load-out drop out
// (both stay in More) and the bar keeps three tabs on one row: Home · main screen · More.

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
  const session = useRequiredSession();
  const areas = useAreas();
  const washroom = pickArea(areas.data, 'washroom');
  const plantId = washroom?.plant_id ?? areas.data?.[0]?.plant_id;
  const myRoles = useMyRoles(session.user.id);
  const roles = myRoles.rolesFor(plantId);
  const isManager = !roles.has('owner') && roles.has('manager');
  // The middle tab depends on the role: wait for the roles, so it never shows Queue then swaps.
  const rolesKnown = myRoles.isSuccess && !!plantId;

  const queue = useQueue(washroom?.id);
  const board = useLoadOutBoard(plantId);
  const queueCount = queue.data?.length ?? 0;
  const loadOutCount = (board.data?.routes ?? []).filter(
    (r) => !r.loaded && r.lines.length > 0,
  ).length;

  return (
    <nav ref={navRef} className="app-nav" aria-label={t('nav.label')}>
      <Tab to="/control" icon={<IconHome size="26" />} label={t('nav.home')} />
      <Tab
        to="/control/washers"
        icon={<IconWasher size="26" />}
        label={t('nav.washers')}
        optional
      />
      {!rolesKnown ? null : isManager ? (
        <Tab to="/control/estimates" icon={<IconBins size="26" />} label={t('nav.estimates')} />
      ) : (
        <Tab
          to="/control/queue"
          icon={<IconQueue size="26" />}
          label={t('nav.queue')}
          badge={queueCount}
        />
      )}
      <Tab
        to="/control/load-out"
        icon={<IconTruck size="26" />}
        label={t('nav.loadOut')}
        badge={loadOutCount}
        optional
      />
      <Tab to="/control/more" icon={<IconMenu size="26" />} label={t('nav.more')} />
    </nav>
  );
}
