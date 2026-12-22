import { recordId } from '@common/lib/zod/custom-types';
import { deleteAccountGroup } from '@services/account-groups';

import { defineTool } from '../define-tool';

export const deleteAccountGroupTool = defineTool({
  name: 'delete_account_group',
  toolset: 'groups-templates',
  access: 'delete',
  description:
    'Delete an account group. Its accounts are not deleted: they are only taken out of the group, and its child groups move up to its parent. Automations that reference the group are paused.',
  input: {
    groupId: recordId().describe('ID of the account group to delete.'),
  },
  run: async ({ userId, args }) => {
    await deleteAccountGroup({ groupId: args.groupId, userId });

    return { deleted: true, groupId: args.groupId };
  },
});
