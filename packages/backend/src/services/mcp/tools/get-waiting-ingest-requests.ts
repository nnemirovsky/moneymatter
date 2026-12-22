import { listWaitingIngestRequests } from '@services/ingest/list-waiting-requests';

import { defineTool } from '../define-tool';

export const getWaitingIngestRequestsTool = defineTool({
  name: 'get_waiting_ingest_requests',
  toolset: 'automations',
  access: 'read',
  description:
    'List the notifications iOS Automation parked in the Automation inbox, newest first: requestId, reason, time, direction (debit: money left, credit: arrived), amount, currencyCode, merchant, card, and exchange for one side of a currency exchange. Read it before acting on "the notice in the inbox" and use its figures and time; log one with log_ingest_request.',
  run: ({ userId }) => listWaitingIngestRequests({ userId }),
});
