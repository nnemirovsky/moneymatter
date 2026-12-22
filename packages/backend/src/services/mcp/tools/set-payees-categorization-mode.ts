import { bulkUpdateCategorizationModeBodySchema } from '@controllers/payees/shared-schemas';
import { bulkUpdateCategorizationMode } from '@services/payees';

import { defineTool } from '../define-tool';

export const setPayeesCategorizationModeTool = defineTool({
  name: 'set_payees_categorization_mode',
  toolset: 'automations',
  access: 'write',
  description:
    'Set the categorization mode of EVERY payee the user has to the same value, replacing the mode each one has now; there is no way to pick payees. To change one payee, use update_payee. Returns { updatedCount }.',
  input: {
    mode: bulkUpdateCategorizationModeBodySchema.shape.mode.describe(
      'enforce (a payee always sets its default category on new transactions), hint (suggests it) or off (ignores it).',
    ),
  },
  run: ({ userId, args }) => bulkUpdateCategorizationMode({ userId, mode: args.mode }),
});
