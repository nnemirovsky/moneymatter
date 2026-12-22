import { FEATURES } from '@bt/shared/types';
import { ZodSettingsPatchSchema } from '@models/user-settings.model';
import { patchUserSettings } from '@services/user-settings/patch-settings';
import omit from 'lodash/omit';

import { defineTool } from '../define-tool';
import { requireFeature } from './helpers';

// The REST patch schema without `ai`: the AI configuration stays in the app. The shape is taken
// from the schema, so a settings key added there is accepted here without a change to this file.
const patchSchema = ZodSettingsPatchSchema.omit({ ai: true });

export const updateUserSettingsTool = defineTool({
  name: 'update_user_settings',
  toolset: 'settings',
  access: 'write',
  // PATCH /user/settings is open to a read-only user and has no checkBaseCurrencyLock.
  allowReadOnly: true,
  lock: false,
  description:
    "Change the user's app settings. Send only the keys to change: the patch is merged into the stored settings, objects key by key, so omitted keys stay. An array replaces the stored one whole, so send the full list. Read the current values with get_user_settings first. Covers language, time zone (timezone, an IANA name; send timeZoneSource 'manual' with it, or the app follows the device again) and clock (hourCycle), notification preferences, dashboard, sidebar, table layout, saved views, import and bank sync options and category lists. A fire key (the FIRE planner inputs) needs a plan that includes the FIRE planner. The AI configuration cannot be changed here. Works for accounts whose plan no longer includes editing, as the app does. Returns the settings after the change.",
  input: patchSchema.shape,
  validate: ({ args }) => {
    if ('ai' in args) {
      throw new Error('AI settings cannot be changed through this tool. Change them in the app.');
    }
    return patchSchema.parse(args);
  },
  run: async ({ userId, args: patch }) => {
    // The gate of the REST route: a `fire` key needs the FIRE planner.
    if (patch.fire !== undefined) await requireFeature({ userId, feature: FEATURES.fire_planner });

    return omit(await patchUserSettings({ userId, patch }), 'ai');
  },
});
