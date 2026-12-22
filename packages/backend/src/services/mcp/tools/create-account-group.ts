import { createAccountGroupBodySchema } from '@controllers/account-groups/account-group-body.schema';
import { createAccountGroup } from '@services/account-groups';
import omit from 'lodash/omit';

import { defineTool } from '../define-tool';
import { presentAccountGroup } from './account-group-output';

export const createAccountGroupTool = defineTool({
  name: 'create_account_group',
  toolset: 'groups-templates',
  access: 'write',
  description:
    'Create an account group (a folder for accounts). Give parentGroupId to nest it under another group, or leave it out (or null) for a top-level group. Put accounts in it afterwards with add_account_to_group. Give a logo as one of logoDomain, logoInitials or logoIcon (logoColor goes with the last two); an image is uploaded in the app only.',
  // The logo image upload stays in the app: a data URL does not belong in a tool call.
  input: omit(createAccountGroupBodySchema.shape, 'logoImage'),
  validate: ({ args }) => createAccountGroupBodySchema.parse(args),
  run: async ({ userId, args }) => {
    const group = await createAccountGroup({ userId, ...args });

    return presentAccountGroup({ group });
  },
});
