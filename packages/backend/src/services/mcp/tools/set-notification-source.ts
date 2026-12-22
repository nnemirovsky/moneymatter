import { recordId } from '@common/lib/zod/custom-types';
import { updateNotificationSource } from '@services/ingest';
import { z } from 'zod';

import { defineTool } from '../define-tool';

export const setNotificationSourceTool = defineTool({
  name: 'set_notification_source',
  toolset: 'automations',
  access: 'write',
  // PATCH /user/settings/notification-sources/:id has no checkBaseCurrencyLock: a source carries no amount.
  lock: false,
  description:
    'Approve an iOS Automation notification source for payments, mute it, or make it a context source (its notifications add the store to a payment, never create one), and set its default account.',
  input: {
    sourceId: recordId(),
    mode: z.enum(['approved', 'muted', 'context']).optional(),
    defaultAccountId: recordId().nullable().optional(),
  },
  run: ({ userId, args: { sourceId, mode, defaultAccountId } }) =>
    updateNotificationSource({ userId, id: sourceId, mode, defaultAccountId }),
});
