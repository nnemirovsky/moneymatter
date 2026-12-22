import { getUserSettings } from '@services/user-settings/get-user-settings';
import omit from 'lodash/omit';

import { defineTool } from '../define-tool';

export const getUserSettingsTool = defineTool({
  name: 'get_user_settings',
  toolset: 'settings',
  access: 'read',
  description:
    "Read the user's app settings: language, time zone and clock, notification preferences, dashboard, sidebar and table layout, saved views, import and bank sync options, and the FIRE planner inputs. Defaults fill in what the user never set. The AI configuration (providers, models, custom instructions) is not part of the result. Change settings with update_user_settings.",
  run: async ({ userId }) => omit(await getUserSettings({ userId }), 'ai'),
});
