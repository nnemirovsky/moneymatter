import { recordId } from '@common/lib/zod/custom-types';
import { addAccountToGroup } from '@services/account-groups';

import { defineTool } from '../define-tool';

export const addAccountToGroupTool = defineTool({
  name: 'add_account_to_group',
  toolset: 'groups-templates',
  access: 'write',
  description:
    "Put an account into an account group. An account sits in one group at a time: adding it moves it out of the group it was in. Works for the user's own accounts and for accounts shared with them.",
  input: {
    groupId: recordId().describe('ID of the account group to put the account in.'),
    accountId: recordId().describe('ID of the account to add.'),
  },
  run: async ({ userId, args }) => {
    const grouping = await addAccountToGroup({ groupId: args.groupId, accountId: args.accountId, userId });

    return { groupId: grouping.groupId, accountId: grouping.accountId };
  },
});
