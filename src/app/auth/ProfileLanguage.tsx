import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { availableLocales, setLanguage } from '../../lib/i18n';
import { APPLY_PROFILE_LANGUAGE_AT_SIGN_IN, languageAtSignIn } from '../../lib/profileLanguage';
import { supabase } from '../../lib/supabase';
import { useRequiredSession } from './sessionContext';

/**
 * After sign-in, switch to the language set for this person in People. Does nothing (and reads
 * nothing) while APPLY_PROFILE_LANGUAGE_AT_SIGN_IN is off. Mounted once in the control layout.
 */
export function ProfileLanguage() {
  const { i18n } = useTranslation();
  const userId = useRequiredSession().user.id;
  const profile = useQuery({
    queryKey: ['profile-language', userId],
    enabled: APPLY_PROFILE_LANGUAGE_AT_SIGN_IN,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('language')
        .eq('user_id', userId)
        .maybeSingle();
      if (error) throw error;
      return data?.language ?? null;
    },
    staleTime: Infinity,
  });
  const next = languageAtSignIn(profile.data, i18n.language, availableLocales);
  useEffect(() => {
    if (next) void setLanguage(next);
  }, [next]);
  return null;
}
