// The language set for a person in People (profiles.language; owner 2026-12-25: one language per
// person). Whether it is applied when they open the app is an open owner question, so it is OFF:
// today the language chosen on the device wins. Turning it on is this one line.
export const APPLY_PROFILE_LANGUAGE_AT_SIGN_IN = false;

/**
 * The language to switch to after sign-in, or null to leave the current one. Only a language the
 * app has text for is ever applied; the switch must be on.
 */
export function languageAtSignIn(
  profileLanguage: string | null | undefined,
  currentLanguage: string,
  available: readonly string[],
  apply: boolean = APPLY_PROFILE_LANGUAGE_AT_SIGN_IN,
): string | null {
  if (!apply || !profileLanguage || !available.includes(profileLanguage)) return null;
  return profileLanguage === currentLanguage ? null : profileLanguage;
}
