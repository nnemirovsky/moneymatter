<template>
  <SettingRow setting-id="clock-format" :label="$t('settings.language.timeZone.clockLabel')">
    <div class="flex flex-wrap gap-2">
      <Button
        v-for="option in options"
        :key="option.value ?? 'automatic'"
        :variant="(userSettings?.hourCycle ?? null) === option.value ? 'default' : 'outline'"
        size="sm"
        :disabled="isPatching || !userSettings"
        @click="handleChange(option.value)"
      >
        {{ $t(option.labelKey) }}
      </Button>
    </div>
  </SettingRow>
</template>

<script setup lang="ts">
import { Button } from '@/components/lib/ui/button';
import { useNotificationCenter } from '@/components/notification-center';
import { useUserSettings } from '@/composable/data-queries/user-settings';
import SettingRow from '@/pages/settings/components/setting-row.vue';
import type { HourCycle } from '@bt/shared/types';
import { useI18n } from 'vue-i18n';

const { t } = useI18n();
const { addSuccessNotification } = useNotificationCenter();
const { data: userSettings, patch, isPatching } = useUserSettings();

// `null` clears the setting, so the clock follows the UI language.
const options: { value: HourCycle | null; labelKey: string }[] = [
  { value: null, labelKey: 'settings.language.timeZone.clock.automatic' },
  { value: 'h23', labelKey: 'settings.language.timeZone.clock.h23' },
  { value: 'h12', labelKey: 'settings.language.timeZone.clock.h12' },
];

// `useUserSettings` reports a failed patch itself.
const handleChange = (hourCycle: HourCycle | null) =>
  patch({ hourCycle }, { onSuccess: () => addSuccessNotification(t('settings.language.timeZone.clockSaved')) });
</script>
