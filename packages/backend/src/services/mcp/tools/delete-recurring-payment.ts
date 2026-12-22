import { recordId } from '@common/lib/zod/custom-types';
import { deleteSubscription } from '@services/subscriptions';

import { defineTool } from '../define-tool';

export const deleteRecurringPaymentTool = defineTool({
  name: 'delete_recurring_payment',
  toolset: 'subscriptions',
  access: 'delete',
  description:
    'Permanently delete a recurring payment. Linked transaction associations are also removed. This action cannot be undone.',
  input: {
    id: recordId().describe('UUID of the recurring payment to delete'),
  },
  run: ({ userId, args }) => deleteSubscription({ id: args.id, userId }),
});
