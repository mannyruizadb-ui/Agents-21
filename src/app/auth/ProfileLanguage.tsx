import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { availableLocales, setLanguage } from '../../lib/i18n';
import { supabase } from '../../lib/supabase';
import { profileLanguageKey } from './profileLanguageStore';

// One language per person (owner 2026-12-25): the language in the person's profile (set by them
// with the language switch, or by the owner / a staff admin in People) is applied when the app
// starts or they sign in, on any phone. A code with no locale file is ignored (the app keeps the
// device's language). Renders nothing.

export function ProfileLanguage({ userId }: { userId: string }) {
  const { i18n } = useTranslation();
  const query = useQuery({
    queryKey: profileLanguageKey(userId),
    queryFn: async (): Promise<string | null> => {
      const res = await supabase
        .from('profiles')
        .select('language')
        .eq('user_id', userId)
        .maybeSingle();
      if (res.error) throw res.error;
      return res.data?.language ?? null;
    },
    staleTime: Infinity,
    retry: 1,
  });
  const code = query.data;
  useEffect(() => {
    if (code && availableLocales.includes(code) && code !== i18n.language) {
      void setLanguage(code, { remember: true });
    }
    // Only when the profile's language arrives or changes; a later switch writes the profile too.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- i18n.language is read, not tracked
  }, [code]);
  return null;
}
