import { recordId } from '@common/lib/zod/custom-types';
import { notificationStatusSchema, notificationTypeSchema } from '@controllers/notifications/shared-schemas';
import { NotFoundError } from '@js/errors';
import { getNotificationById, getNotifications, getUnreadCount } from '@services/notifications';
import { z } from 'zod';

import { defineTool } from '../define-tool';

export const getNotificationsTool = defineTool({
  name: 'get_notifications',
  toolset: 'settings',
  access: 'read',
  description:
    "List the user's in-app notifications, newest first (budget alerts, reminders, bank sync messages, release notes), dismissed ones only by status. Returns { data, total, unreadCount }, unreadCount ignoring filters; page with limit and offset. notificationId returns that one instead. Mark read with mark_notifications_read, hide with dismiss_notification.",
  input: {
    notificationId: recordId()
      .optional()
      .describe('Read this one notification, including a dismissed one. The other arguments are ignored'),
    status: notificationStatusSchema
      .optional()
      .describe('"unread", "read" or "dismissed". Without it the list holds unread and read notifications only'),
    type: notificationTypeSchema
      .optional()
      .describe('Only notifications of this type, e.g. "budget_alert" or "system"'),
    limit: z.number().min(1).max(100).default(50).describe('Page size, 1 to 100. Default 50'),
    offset: z.number().min(0).default(0).describe('Offset into the list, 0 or more. Default 0'),
  },
  run: async ({ userId, args: { notificationId, status, type, limit, offset } }) => {
    if (notificationId) {
      const notification = await getNotificationById({ id: notificationId, userId });
      if (!notification) throw new NotFoundError({ message: 'Notification not found.' });

      return notification;
    }

    const [result, unreadCount] = await Promise.all([
      getNotifications({ userId, status, type, limit, offset }),
      getUnreadCount({ userId }),
    ]);

    return { data: result.data, total: result.total, unreadCount };
  },
});
