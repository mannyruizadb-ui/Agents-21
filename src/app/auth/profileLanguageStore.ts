import { supabase } from '../../lib/supabase';

// The signed-in person's profile language (owner 2026-12-25: one language per person).

export const profileLanguageKey = (userId: string) => ['profile-language', userId] as const;

/** Saves the signed-in person's own language (the in-app language switch). Best effort. */
export async function saveOwnLanguage(code: string): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  if (!userId) return null;
  const res = await supabase.from('profiles').update({ language: code }).eq('user_id', userId);
  return res.error ? null : userId;
}
