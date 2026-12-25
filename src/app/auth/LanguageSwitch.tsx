import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { availableLocales, setLanguage } from '../../lib/i18n';
import { languageNativeName } from '../../lib/languagePrefs';
import { profileLanguageKey, saveOwnLanguage } from './profileLanguageStore';

/**
 * One button per locale file that exists (src/locales/*.json), named in its own language.
 * Works before sign-in, when the languages table isn't readable yet. The choice is remembered on
 * this device and, when signed in, in the person's profile (so it follows them to any phone).
 * Visible text = accessible name; aria-pressed marks the current language.
 */
export function LanguageSwitch() {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const current = i18n.resolvedLanguage ?? i18n.language;
  const choose = async (code: string) => {
    await setLanguage(code, { remember: true });
    const userId = await saveOwnLanguage(code);
    if (userId) qc.setQueryData(profileLanguageKey(userId), code);
  };

  return (
    <div className="language-switch" role="group" aria-labelledby="language-switch-label">
      <span id="language-switch-label" className="language-switch-label">
        {t('language.label')}
      </span>
      <div className="actions">
        {availableLocales.map((code) => (
          <button
            key={code}
            type="button"
            lang={code}
            className={code === current ? undefined : 'secondary'}
            aria-pressed={code === current}
            onClick={() => void choose(code)}
          >
            {languageNativeName(code)}
          </button>
        ))}
      </div>
    </div>
  );
}
