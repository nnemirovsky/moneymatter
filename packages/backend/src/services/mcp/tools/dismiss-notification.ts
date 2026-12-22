import { recordId } from '@common/lib/zod/custom-types';
import { dismissNotification } from '@services/notifications';

import { defineTool } from '../define-tool';

export const dismissNotificationTool = defineTool({
  name: 'dismiss_notification',
  toolset: 'settings',
  access: 'write',
  // POST /notifications/:id/dismiss is open to a read-only user and has no checkBaseCurrencyLock.
  allowReadOnly: true,
  lock: false,
  description:
    'Dismiss a notification: it leaves the default list of get_notifications and stops counting as unread. Returns { success }; success is false when the id is unknown.',
  input: {
    notificationId: recordId().describe('Notification to dismiss (from get_notifications)'),
  },
  run: async ({ userId, args }) => ({ success: await dismissNotification({ id: args.notificationId, userId }) }),
});
