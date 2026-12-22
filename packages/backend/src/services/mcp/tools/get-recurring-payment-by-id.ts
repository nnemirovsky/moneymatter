import { recordId } from '@common/lib/zod/custom-types';
import { slimSubscriptionDetailForMcp } from '@services/mcp/serializers';
import { getSubscriptionById } from '@services/subscriptions';

import { defineTool } from '../define-tool';

export const getRecurringPaymentByIdTool = defineTool({
  name: 'get_recurring_payment_by_id',
  toolset: 'subscriptions',
  access: 'read',
  description:
    'Retrieve a single recurring payment by its ID including all linked transactions (with match source and date) and the computed next expected payment date.',
  input: {
    id: recordId().describe('UUID of the recurring payment to retrieve'),
  },
  run: async ({ userId, args }) => {
    const result = await getSubscriptionById({ id: args.id, userId });

    return slimSubscriptionDetailForMcp(result);
  },
});
