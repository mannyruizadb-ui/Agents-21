import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { setLanguage } from '../../lib/i18n';
import { languageNativeName } from '../../lib/languagePrefs';
import { supabase } from '../../lib/supabase';
import { errorMessageKey, unwrap } from '../washroom/rpcError';

// People (owner 2026-12-25): each person's app language, set by the owner through set_user_language.
// Only languages the plant has turned on AND the app has text for are offered, so nobody can be given
// a language the app can't show. Changing your own applies it at once; for someone else it is saved
// on their account (applying it when they open the app waits on the owner: lib/profileLanguage.ts).

export function PersonLanguage({
  plantId,
  userId,
  name,
  isSelf,
  language,
  languages,
  onStatus,
}: {
  plantId: string;
  userId: string;
  name: string;
  isSelf: boolean;
  language: string | null;
  /** Enabled for the plant and with a locale file. */
  languages: readonly string[];
  onStatus: (message: string) => void;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const set = useMutation({
    mutationFn: async (code: string) =>
      unwrap(
        await supabase.rpc('set_user_language', {
          p_plant_id: plantId,
          p_user_id: userId,
          p_language: code,
        }),
      ),
    onSuccess: async (_r, code) => {
      onStatus(t('people.languageSaved', { name, language: languageNativeName(code) }));
      if (isSelf) await setLanguage(code, { remember: true });
    },
    onError: (e) => onStatus(t(errorMessageKey(e))),
    onSettled: () => void qc.invalidateQueries({ queryKey: ['people', plantId] }),
  });
  const id = `lang-${userId}`;
  const current = set.isPending ? set.variables : language;
  // Keep showing a language that was turned off for the plant, so the box never lies.
  const options = current && !languages.includes(current) ? [...languages, current] : languages;
  if (options.length < 2 && !!current) return null; // only one language: nothing to choose
  return (
    <div className="field person-language">
      <label htmlFor={id}>{t('people.languageLabel')}</label>
      <select
        id={id}
        value={current ?? ''}
        disabled={set.isPending}
        onChange={(e) => e.target.value && set.mutate(e.target.value)}
      >
        {!current && <option value="">{t('people.languageNotSet')}</option>}
        {options.map((code) => (
          <option key={code} value={code} lang={code}>
            {languageNativeName(code)}
          </option>
        ))}
      </select>
    </div>
  );
}
