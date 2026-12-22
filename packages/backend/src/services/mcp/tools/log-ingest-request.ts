import { recordId } from '@common/lib/zod/custom-types';
import { t } from '@i18n/index';
import { ValidationError } from '@js/errors';
import { approveParkedRequest } from '@services/ingest/event/approve-parked-request';
import { z } from 'zod';

import { defineTool } from '../define-tool';

export const logIngestRequestTool = defineTool({
  name: 'log_ingest_request',
  toolset: 'automations',
  access: 'write',
  description:
    'Log a payment iOS Automation parked (unknown account, possible own transfer, doubtful reading). counterAccountId logs it as a transfer, the other side at the notice time; otherwise payeeId and categoryId override the payee and category.',
  input: {
    requestId: recordId().describe('ID of the parked request (requestId in get_waiting_ingest_requests)'),
    accountId: recordId().optional().describe('The account to log the payment on'),
    counterAccountId: recordId()
      .optional()
      .describe('Log it as a transfer: the account of the other side; a one-sided notice also needs counterAmount'),
    counterAmount: z
      .number()
      .positive()
      .optional()
      .describe(
        'For a one-sided notice: what the other account takes, in its currency; required when it differs from the notice currency, else the notice amount',
      ),
    direction: z.enum(['debit', 'credit']).optional(),
    note: z.string().max(2000).optional().describe('The note; an empty string means none'),
    payeeId: recordId().optional().describe('Payee override; not for a transfer'),
    categoryId: recordId().optional().describe('Category override; not for a transfer'),
  },
  validate: ({ args }) => {
    // A transfer between the owner's accounts has no payee and no category, so the overrides are refused on one.
    if (args.counterAccountId && (args.payeeId || args.categoryId)) {
      throw new ValidationError({ message: t({ key: 'ingest.transferTakesNoPayee' }) });
    }
    return args;
  },
  run: ({ userId, args }) => approveParkedRequest({ userId, ...args }),
});
