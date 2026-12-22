import {
  NOTIFICATION_TYPES,
  type NotificationModel,
  type NotificationType,
  type ShareInvitationNotificationPayload,
} from '@bt/shared/types';
import { isAssistantNotificationType, renderAssistantBody } from '@services/assistant-push/assistant-push-text';

type RenderableNotification = Pick<NotificationModel, 'type' | 'message' | 'payload'>;

const RECEIVED_TYPES: readonly NotificationType[] = [
  NOTIFICATION_TYPES.shareInvitationReceived,
  NOTIFICATION_TYPES.householdInvitationReceived,
];

/**
 * The text under the push title, mirroring what the bell shows: `@owner · resource` for a received
 * invitation, the assistant's own text in `locale`, else the stored message. `null` means no body.
 */
export const renderPushBody = ({
  notification,
  locale,
}: {
  notification: RenderableNotification;
  locale: string;
}): string | null => {
  // Rendered from the payload, so a stored message can never reach the lock screen.
  if (isAssistantNotificationType({ type: notification.type })) {
    return renderAssistantBody({ type: notification.type, payload: notification.payload ?? {}, locale });
  }

  if (!RECEIVED_TYPES.includes(notification.type)) return notification.message || null;

  const { owner, resourceName } = (notification.payload ?? {}) as Partial<ShareInvitationNotificationPayload>;
  return [owner?.username && `@${owner.username}`, resourceName].filter(Boolean).join(' · ') || null;
};
