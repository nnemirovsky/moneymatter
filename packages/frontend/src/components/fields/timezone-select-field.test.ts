import { type VueWrapper, mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import type { ComponentPublicInstance } from 'vue';
import { createI18n } from 'vue-i18n';

import SelectField from './select-field.vue';
import TimezoneSelectField from './timezone-select-field.vue';

interface Option {
  value: string;
  label: string;
}
/** `SelectField` is generic, which the test utils cannot type. */
type SelectWrapper = VueWrapper<ComponentPublicInstance<{ modelValue: Option | null; values: Option[] }>>;

const SPECIAL = { value: '__automatic__', label: 'Automatic: Asia/Tbilisi' };

const i18n = createI18n({ legacy: false, locale: 'en', missingWarn: false, fallbackWarn: false, messages: { en: {} } });

const mountField = (props: { modelValue: string | null; specialOptions?: Option[] }) => {
  const wrapper = mount(TimezoneSelectField, { props, global: { plugins: [i18n] } });
  return { wrapper, select: wrapper.findComponent(SelectField) as unknown as SelectWrapper };
};

describe('TimezoneSelectField', () => {
  it('selects a zone stored under another name of the same zone', () => {
    const { select } = mountField({ modelValue: 'Europe/Kiev' });
    expect(select.props('modelValue')).toMatchObject({ value: expect.stringMatching(/^Europe\/(Kiev|Kyiv)$/) });
  });

  it('lists the special options first and shows the selected one', () => {
    const { select } = mountField({ modelValue: SPECIAL.value, specialOptions: [SPECIAL] });
    expect(select.props('values').slice(0, 2)).toMatchObject([{ value: SPECIAL.value }, { value: 'UTC' }]);
    expect(select.props('modelValue')).toMatchObject(SPECIAL);
  });

  it('emits the value of the picked option', () => {
    const { wrapper, select } = mountField({ modelValue: null });
    select.vm.$emit('update:modelValue', { value: 'Asia/Tbilisi', label: 'Tbilisi' });
    expect(wrapper.emitted('update:modelValue')).toEqual([['Asia/Tbilisi']]);
  });
});
