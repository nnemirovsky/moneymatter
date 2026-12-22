import { getDeviceTimezone, isSameTimezone } from '@/js/helpers/timezone';
import type { TimeZoneSource } from '@bt/shared/types';
import { type Ref, onScopeDispose, watch } from 'vue';

/**
 * In automatic mode the device zone is the user's zone, so it is written to the profile for the
 * server-side paths (AI, ingest, imports, reports). Runs once settings are there and whenever the
 * tab becomes visible again; with two devices in different zones the last one opened wins.
 */
export const useDeviceTimeZoneSync = ({
  settings,
  patch,
  onSynced,
  getDeviceZone = getDeviceTimezone,
}: {
  /** `undefined` holds the sync back: settings not loaded, or a user still in onboarding. */
  settings: Readonly<Ref<{ timezone?: string; timeZoneSource?: TimeZoneSource } | undefined>>;
  patch: (params: { timezone: string }) => Promise<unknown>;
  /** Runs after the zone is saved. `isFirst` marks a user who had no zone before. */
  onSynced?: (params: { timezone: string; isFirst: boolean }) => void;
  getDeviceZone?: () => string;
}) => {
  // Settings are re-read before a patch lands; remembering the zone in flight keeps one change to one call.
  let inFlightZone: string | null = null;

  const sync = async () => {
    const current = settings.value;
    if (!current || current.timeZoneSource === 'manual') return;

    const zone = getDeviceZone();
    if (zone === inFlightZone) return;
    if (current.timezone && isSameTimezone({ a: zone, b: current.timezone })) return;

    inFlightZone = zone;
    try {
      await patch({ timezone: zone });
    } catch {
      inFlightZone = null;
      return;
    }
    onSynced?.({ timezone: zone, isFirst: !current.timezone });
  };

  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') sync();
  };

  watch(
    () => [settings.value !== undefined, settings.value?.timezone, settings.value?.timeZoneSource] as const,
    ([, timezone]) => {
      if (timezone === inFlightZone) inFlightZone = null;
      sync();
    },
    { immediate: true },
  );
  document.addEventListener('visibilitychange', onVisibilityChange);
  onScopeDispose(() => document.removeEventListener('visibilitychange', onVisibilityChange));
};
