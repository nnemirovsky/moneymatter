import { recordId } from '@common/lib/zod/custom-types';
import { removeAccountFromGroup } from '@services/account-groups';
import { z } from 'zod';

import { defineTool } from '../define-tool';

export const removeAccountsFromGroupTool = defineTool({
  name: 'remove_accounts_from_group',
  toolset: 'groups-templates',
  access: 'write',
  description: 'Take accounts out of an account group. The accounts are not deleted, they just become ungrouped.',
  input: {
    groupId: recordId().describe('ID of the account group to take the accounts out of.'),
    accountIds: z.array(recordId()).describe('IDs of the accounts to remove from the group.'),
  },
  run: async ({ userId, args: { groupId, accountIds } }) => {
    await removeAccountFromGroup({ groupId, accountIds, userId });

    return { removed: true, groupId, accountIds };
  },
});
