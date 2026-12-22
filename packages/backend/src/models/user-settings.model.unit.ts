import { SUPPORTED_LOCALES } from '@bt/shared/i18n/locales';
import { describe, expect, it } from '@jest/globals';

import { ZodSettingsPatchSchema, ZodSettingsSchema } from './user-settings.model';

describe('ZodSettingsSchema – locale field', () => {
  it('accepts English locale', () => {
    const result = ZodSettingsSchema.safeParse({ locale: SUPPORTED_LOCALES.ENGLISH });
    expect(result.success).toBe(true);
  });

  it('accepts Ukrainian locale', () => {
    const result = ZodSettingsSchema.safeParse({ locale: SUPPORTED_LOCALES.UKRAINIAN });
    expect(result.success).toBe(true);
  });

  it.each(Object.values(SUPPORTED_LOCALES))('accepts every supported locale (%s)', (locale) => {
    const result = ZodSettingsSchema.safeParse({ locale });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.locale).toBe(locale);
  });

  it('rejects an unsupported locale', () => {
    const result = ZodSettingsSchema.safeParse({ locale: 'xx' });
    expect(result.success).toBe(false);
  });

  it('defaults to English when locale is omitted', () => {
    const result = ZodSettingsSchema.safeParse({});
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.locale).toBe(SUPPORTED_LOCALES.ENGLISH);
  });
});

describe('ZodSettingsPatchSchema – locale field', () => {
  it('accepts English locale', () => {
    const result = ZodSettingsPatchSchema.safeParse({ locale: SUPPORTED_LOCALES.ENGLISH });
    expect(result.success).toBe(true);
  });

  it('accepts Ukrainian locale', () => {
    const result = ZodSettingsPatchSchema.safeParse({ locale: SUPPORTED_LOCALES.UKRAINIAN });
    expect(result.success).toBe(true);
  });

  it.each(Object.values(SUPPORTED_LOCALES))('accepts every supported locale (%s)', (locale) => {
    const result = ZodSettingsPatchSchema.safeParse({ locale });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.locale).toBe(locale);
  });

  it('rejects an unsupported locale', () => {
    const result = ZodSettingsPatchSchema.safeParse({ locale: 'xx' });
    expect(result.success).toBe(false);
  });

  it('omits locale when not provided (patch schema has no default)', () => {
    const result = ZodSettingsPatchSchema.safeParse({});
    expect(result.success).toBe(true);
    // Patch schema intentionally has no default – absent locale stays undefined
    // so the deep-merge preserves the stored value instead of clobbering it
    if (result.success) expect(result.data.locale).toBeUndefined();
  });
});

describe('ZodSettingsSchema – assistant notification preferences', () => {
  it('accepts a single channel and adds no defaults', () => {
    const settings = ZodSettingsSchema.safeParse({ notifications: { assistant: { browser: false } } });
    const patch = ZodSettingsPatchSchema.safeParse({ notifications: { assistant: { enabled: false } } });

    expect(settings.data?.notifications).toStrictEqual({ assistant: { browser: false } });
    expect(patch.data).toStrictEqual({ notifications: { assistant: { enabled: false } } });
  });

  it('rejects an email channel, which the assistant never sends', () => {
    expect(ZodSettingsPatchSchema.safeParse({ notifications: { assistant: { email: true } } }).success).toBe(false);
  });
});

describe('ZodSettingsSchema – time zone keys', () => {
  it('stores where the zone comes from and the clock, and a patch may clear the clock', () => {
    expect(
      ZodSettingsSchema.safeParse({ timezone: 'Asia/Tbilisi', timeZoneSource: 'manual', hourCycle: 'h23' }).data,
    ).toMatchObject({ timezone: 'Asia/Tbilisi', timeZoneSource: 'manual', hourCycle: 'h23' });
    expect(ZodSettingsPatchSchema.safeParse({ hourCycle: null }).success).toBe(true);
    expect(ZodSettingsPatchSchema.safeParse({ timezone: null }).success).toBe(false);
  });
});

describe('ZodSettingsSchema – ai.chat.retentionDays', () => {
  it.each([7, 30, 90, 365, null])('accepts %s', (retentionDays) => {
    const result = ZodSettingsSchema.safeParse({ ai: { chat: { retentionDays } } });

    expect(result.success).toBe(true);
    if (result.success) expect(result.data.ai?.chat?.retentionDays).toBe(retentionDays);
  });

  it('refuses a period that is not on the list', () => {
    expect(ZodSettingsSchema.safeParse({ ai: { chat: { retentionDays: 14 } } }).success).toBe(false);
  });

  it('adds no default, so a read of a user who never chose leaves it unset', () => {
    const result = ZodSettingsSchema.safeParse({ ai: { chat: {} } });

    expect(result.success).toBe(true);
    if (result.success) expect(result.data.ai?.chat?.retentionDays).toBeUndefined();
  });

  it('is not writable through the PATCH schema', () => {
    const result = ZodSettingsPatchSchema.safeParse({ ai: { chat: { retentionDays: 7 } } });

    expect(result.success).toBe(true);
    if (result.success) expect(result.data.ai).toStrictEqual({});
  });
});
