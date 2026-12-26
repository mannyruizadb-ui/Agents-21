import { describe, expect, it } from 'vitest';
import { APPLY_PROFILE_LANGUAGE_AT_SIGN_IN, languageAtSignIn } from './profileLanguage';

describe('languageAtSignIn', () => {
  it('is off until the owner decides', () => {
    expect(APPLY_PROFILE_LANGUAGE_AT_SIGN_IN).toBe(false);
    expect(languageAtSignIn('es', 'en', ['en', 'es'])).toBeNull();
  });

  it('applies the person language once switched on', () => {
    expect(languageAtSignIn('es', 'en', ['en', 'es'], true)).toBe('es');
  });

  it('never applies a language the app has no text for, or the one already shown', () => {
    expect(languageAtSignIn('ht', 'en', ['en', 'es'], true)).toBeNull();
    expect(languageAtSignIn('en', 'en', ['en', 'es'], true)).toBeNull();
    expect(languageAtSignIn(null, 'en', ['en', 'es'], true)).toBeNull();
  });
});
