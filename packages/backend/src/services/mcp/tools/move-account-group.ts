import { recordId } from '@common/lib/zod/custom-types';
import { t } from '@i18n/index';
import { NotFoundError } from '@js/errors';
import { moveAccountGroup } from '@services/account-groups';

import { defineTool } from '../define-tool';
import { presentAccountGroup } from './account-group-output';

export const moveAccountGroupTool = defineTool({
  name: 'move_account_group',
  toolset: 'groups-templates',
  access: 'write',
  description:
    'Move an account group under another group, or to the top level with newParentGroupId null. This moves a group, not an account: to put an account in a group use add_account_to_group. Returns the moved group.',
  input: {
    groupId: recordId().describe('ID of the account group to move.'),
    newParentGroupId: recordId()
      .nullable()
      .describe('ID of the group to nest it under, or null to make it a top-level group.'),
  },
  run: async ({ userId, args }) => {
    const [updatedCount, updatedGroups] = await moveAccountGroup({
      groupId: args.groupId,
      newParentGroupId: args.newParentGroupId,
      userId,
    });

    if (updatedCount === 0) {
      throw new NotFoundError({ message: t({ key: 'accounts.groupNotFound' }) });
    }

    return presentAccountGroup({ group: updatedGroups[0]! });
  },
});
