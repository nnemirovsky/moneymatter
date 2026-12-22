import { recordId } from '@common/lib/zod/custom-types';
import { nonNegativeAmountSchema } from '@controllers/transactions.controller/schemas';
import { confirmIngestedPayment } from '@services/ingest/confirm-ingested-payment';
import { z } from 'zod';

import { defineTool } from '../define-tool';

export const confirmIngestPaymentTool = defineTool({
  name: 'confirm_ingest_payment',
  toolset: 'automations',
  access: 'write',
  description:
    'Confirm a payment iOS Automation logged, optionally correcting its account (moves it), amount, payee, category or note.',
  input: {
    transactionId: recordId(),
    accountId: recordId().optional(),
    amount: nonNegativeAmountSchema().optional(),
    payeeId: recordId().optional(),
    categoryId: recordId().optional(),
    note: z.string().max(2000).optional().describe('The note; an empty string clears it'),
  },
  run: ({ userId, args }) => confirmIngestedPayment({ userId, ...args }),
});
