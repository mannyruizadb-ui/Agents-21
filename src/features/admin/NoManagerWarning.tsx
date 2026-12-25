import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { IconWarning } from '../washroom/Icons';
import { useNoManagerShifts } from './useManagerSchedule';

// Owner warning (review 2026-12-25, #8): a shift in the next 24 h with no manager on duty means
// tasks sent to "Manager on duty" and washer alarms for it come to the owners instead (server
// fallback, owner 2026-12-25). Not hideable; it goes away once a manager is ticked for that shift
// in People. Data: get_unstaffed_shifts, which is owner only, so only owner screens render this.

export function NoManagerWarning({
  plantId,
  linkToPeople,
}: {
  plantId: string;
  linkToPeople: boolean;
}) {
  const { t } = useTranslation();
  const missing = useNoManagerShifts(plantId);
  if (missing.length === 0) return null;
  const shiftName = (name: string) =>
    t(`finished_goods.shiftNames.${name.trim().toLowerCase()}`, { defaultValue: name });
  return (
    <div className="home-banner home-banner-bad" role="alert">
      {missing.map((m) => (
        <p key={`${m.area_name}|${m.name}`}>
          <IconWarning /> {t('people.noManager', { shift: shiftName(m.name), area: m.area_name })}
        </p>
      ))}
      {linkToPeople && (
        <Link to="/control/people" className="home-banner-action">
          {t('people.setInPeople')}
        </Link>
      )}
    </div>
  );
}
