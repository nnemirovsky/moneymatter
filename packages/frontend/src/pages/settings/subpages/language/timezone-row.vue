<template>
  <SettingRow
    setting-id="timezone"
    :label="$t('settings.general.timezone.label')"
    :description="$t('settings.general.timezone.description')"
  >
    <TimezoneSelectField
      class="w-64 shrink-0"
      :model-value="selectedValue"
      :special-options="specialOptions"
      :placeholder="$t('settings.general.timezone.placeholder')"
      :disabled="isPatching || !userSettings"
      @update:model-value="handleChange"
    />
  </SettingRow>
</template>

<script setup lang="ts">
import TimezoneSelectField from '@/components/fields/timezone-select-field.vue';
import { useNotificationCenter } from '@/components/notification-center';
import { useUserSettings } from '@/composable/data-queries/user-settings';
import { getDeviceTimezone } from '@/js/helpers';
import { useQueryClient } from '@tanstack/vue-query';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';

import SettingRow from '@/pages/settings/components/setting-row.vue';

// Stands for "follow the device" in the zone picker; it cannot collide with an IANA name.
const AUTOMATIC_VALUE = '__automatic__';

const { t } = useI18n();
const { addSuccessNotification, addErrorNotification } = useNotificationCenter();
const { data: userSettings, patch, isPatching } = useUserSettings();
const queryClient = useQueryClient();

const specialOptions = computed(() => [
  {
    value: AUTOMATIC_VALUE,
    label: t('settings.language.timeZone.automatic', { zone: getDeviceTimezone().replaceAll('_', ' ') }),
  },
]);

const selectedValue = computed(() => {
  const settings = userSettings.value;
  return settings?.timeZoneSource === 'manual' && settings.timezone ? settings.timezone : AUTOMATIC_VALUE;
});

const handleChange = (value: string) =>
  patch(
    value === AUTOMATIC_VALUE
      ? { timeZoneSource: 'device', timezone: getDeviceTimezone() }
      : { timeZoneSource: 'manual', timezone: value },
    {
      onSuccess: () => {
        // Every day-bucketed query depends on the zone.
        queryClient.invalidateQueries();
        addSuccessNotification(t('settings.general.timezone.successNotification'));
      },
      onError: () => addErrorNotification(t('settings.general.timezone.errorNotification')),
    },
  );
</script>
