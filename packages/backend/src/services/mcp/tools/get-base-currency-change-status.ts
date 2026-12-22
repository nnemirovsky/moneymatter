import { getBaseCurrencyChangeStatus } from '@services/currencies/base-currency-change-status.service';

import { defineTool } from '../define-tool';

export const getBaseCurrencyChangeStatusTool = defineTool({
  name: 'get_base_currency_change_status',
  toolset: 'currencies',
  access: 'read',
  description:
    'Get the state of the base-currency change started by change_base_currency: idle (none ran or it aged out), queued, running (with its current step), completed (with the counts of what was recalculated) or failed (with the reason). While it is queued or running, other edits are refused.',
  run: ({ userId }) => getBaseCurrencyChangeStatus({ userId }),
});
