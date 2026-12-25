import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { IconFolded } from '../finished-goods/IconFolded';
import { IconBins, IconQueue, IconTasks, IconTruck, IconWasher } from '../washroom/Icons';
import type { TabId } from './layout';

export interface TabInfo {
  to: string;
  label: string;
  icon: (size: string) => ReactNode;
}

/** Route, word and icon of each bottom-bar tab (the bar and the layout editor's preview). */
export function useTabInfo() {
  const { t } = useTranslation();
  return (id: TabId): TabInfo => {
    switch (id) {
      case 'washers':
        return {
          to: '/control/washers',
          label: t('nav.washers'),
          icon: (s) => <IconWasher size={s} />,
        };
      case 'queue':
        return { to: '/control/queue', label: t('nav.queue'), icon: (s) => <IconQueue size={s} /> };
      case 'estimates':
        return {
          to: '/control/estimates',
          label: t('nav.estimates'),
          icon: (s) => <IconBins size={s} />,
        };
      case 'loadOut':
        return {
          to: '/control/load-out',
          label: t('nav.loadOut'),
          icon: (s) => <IconTruck size={s} />,
        };
      case 'finishedGoods':
        return {
          to: '/control/finished-goods',
          label: t('nav.finishedGoods'),
          icon: (s) => <IconFolded size={s} />,
        };
      case 'tasks':
        return { to: '/control/tasks', label: t('nav.tasks'), icon: (s) => <IconTasks size={s} /> };
    }
  };
}
