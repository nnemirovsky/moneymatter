import { recordId } from '@common/lib/zod/custom-types';
import { updateAccountGroupBodySchema } from '@controllers/account-groups/account-group-body.schema';
import { updateAccountGroup } from '@services/account-groups';
import omit from 'lodash/omit';

import { defineTool } from '../define-tool';
import { presentAccountGroup } from './account-group-output';

export const updateAccountGroupTool = defineTool({
  name: 'update_account_group',
  toolset: 'groups-templates',
  access: 'write',
  description:
    'Update an account group: name, parentGroupId (a group id to nest it under that group, null for the top level) and logo. Only the fields you send change. A logo is one of logoDomain, logoInitials or logoIcon (logoColor goes with the last two); null clears a logo field, and an image is uploaded in the app only. Returns the updated group.',
  input: {
    groupId: recordId().describe('ID of the account group to update.'),
    // The logo image upload stays in the app: a data URL does not belong in a tool call.
    ...omit(updateAccountGroupBodySchema.shape, 'logoImage'),
  },
  validate: ({ args }) => {
    const { groupId, ...body } = args;
    return { groupId, body: updateAccountGroupBodySchema.parse(body) };
  },
  run: async ({ userId, args: { groupId, body } }) => {
    const group = await updateAccountGroup({ userId, groupId, ...body });

    return presentAccountGroup({ group });
  },
});
