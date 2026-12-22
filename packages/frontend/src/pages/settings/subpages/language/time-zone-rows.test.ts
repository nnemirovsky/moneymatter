import TimezoneSelectField from '@/components/fields/timezone-select-field.vue';
import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';

import ClockFormatRow from './clock-format-row.vue';
import TimezoneRow from './timezone-row.vue';

const patch = vi.fn();
const settings = ref<Record<string, unknown> | undefined>({});

vi.mock('@/composable/data-queries/user-settings', () => ({
  useUserSettings: () => ({ data: settings, patch, isPatching: ref(false) }),
}));
vi.mock('@/components/notification-center', () => ({
  useNotificationCenter: () => ({ addSuccessNotification: vi.fn(), addErrorNotification: vi.fn() }),
}));
vi.mock('@/js/helpers', () => ({ getDeviceTimezone: () => 'Asia/Tbilisi' }));
vi.mock('@tanstack/vue-query', () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));

const global = { mocks: { $t: (key: string) => key }, stubs: { TimezoneSelectField: true } };
const zoneField = () => mount(TimezoneRow, { global }).findComponent(TimezoneSelectField);
const patches = () => patch.mock.calls.map(([body]) => body);

describe('time zone settings rows', () => {
  beforeEach(() => {
    patch.mockReset();
    settings.value = {};
  });

  it('saves the device source and zone when Automatic is chosen', () => {
    zoneField().vm.$emit('update:modelValue', '__automatic__');
    expect(patches()).toStrictEqual([{ timeZoneSource: 'device', timezone: 'Asia/Tbilisi' }]);
  });

  it('saves the manual source and the zone when a zone is chosen', () => {
    zoneField().vm.$emit('update:modelValue', 'America/New_York');
    expect(patches()).toStrictEqual([{ timeZoneSource: 'manual', timezone: 'America/New_York' }]);
  });

  it('selects Automatic unless the source is manual', () => {
    settings.value = { timezone: 'Asia/Tbilisi', timeZoneSource: 'device' };
    expect(zoneField().props('modelValue')).toBe('__automatic__');

    settings.value = { timezone: 'Asia/Tbilisi', timeZoneSource: 'manual' };
    expect(zoneField().props('modelValue')).toBe('Asia/Tbilisi');
  });

  it('saves hourCycle for 24-hour and 12-hour, and null for Automatic', async () => {
    settings.value = { hourCycle: 'h12' };
    const buttons = mount(ClockFormatRow, { global }).findAll('button');
    expect(buttons).toHaveLength(3);

    for (const button of [buttons[1]!, buttons[2]!, buttons[0]!]) await button.trigger('click');
    expect(patches()).toStrictEqual([{ hourCycle: 'h23' }, { hourCycle: 'h12' }, { hourCycle: null }]);
  });
});
