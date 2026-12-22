import { recordId } from '@common/lib/zod/custom-types';
import { markAllAsRead, markAsRead } from '@services/notifications';

import { defineTool } from '../define-tool';

export const markNotificationsReadTool = defineTool({
  name: 'mark_notifications_read',
  toolset: 'settings',
  access: 'write',
  // POST /notifications/read-all and POST /notifications/:id/read are open to a read-only user and
  // have no checkBaseCurrencyLock.
  allowReadOnly: true,
  lock: false,
  description:
    'Mark notifications read: one by notificationId, returning { success } (false for an unknown id), else all unread, returning { updated } with the count. Works on plans without editing, like the app inbox.',
  input: {
    notificationId: recordId()
      .optional()
      .describe('Notification to mark read (from get_notifications). Omit to mark every unread notification read'),
  },
  run: async ({ userId, args }) =>
    args.notificationId
      ? { success: await markAsRead({ id: args.notificationId, userId }) }
      : { updated: await markAllAsRead({ userId }) },
});
