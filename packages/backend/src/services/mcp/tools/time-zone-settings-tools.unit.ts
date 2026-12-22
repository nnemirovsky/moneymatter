import { describe, expect, it, jest } from '@jest/globals';

// Block the real service, whose import chain builds queues at module scope and would open
// Redis connections in a unit test.
jest.mock('@services/user-settings/patch-settings', () => ({ patchUserSettings: jest.fn() }));

import { updateUserSettingsTool } from './update-user-settings';

const validate = ({ args }: { args: unknown }) => updateUserSettingsTool.validate!({ args: args as never });

describe('update_user_settings time zone keys', () => {
  it('accepts timezone, timeZoneSource and hourCycle', () => {
    const args = { timezone: 'Asia/Tbilisi', timeZoneSource: 'manual', hourCycle: 'h23' };
    expect(validate({ args })).toStrictEqual(args);
  });

  it('accepts hourCycle null to return to the language default', () => {
    expect(validate({ args: { hourCycle: null } })).toStrictEqual({ hourCycle: null });
  });

  it('refuses an unknown source and hour cycle', () => {
    expect(() => validate({ args: { timeZoneSource: 'auto' } })).toThrow();
    expect(() => validate({ args: { hourCycle: 'h24' } })).toThrow();
  });
});
