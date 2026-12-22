import { chatSettingsFields, chatSettingsUpdateSchema } from '@services/chat/threads/chat-settings-schema';
import { updateChatSettings } from '@services/chat/threads/update-chat-settings.service';

import { defineTool } from '../define-tool';

export const updateChatSettingsTool = defineTool({
  name: 'update_chat_settings',
  toolset: 'settings',
  access: 'write',
  // PUT /chat/settings is open to a read-only user and has no checkBaseCurrencyLock: the settings touch no amounts.
  allowReadOnly: true,
  lock: false,
  description:
    'Change the AI chat settings. retentionDays: days an unpinned thread is kept after its last message (7, 30, 90 or 365; null keeps it until deleted); resolved Automation inbox cards older than that are deleted too. inboxKeepResolved: how many resolved inbox cards to keep, newest first (10 to 1000); waiting cards are never deleted. Send only what changes. Returns the settings.',
  input: chatSettingsFields,
  validate: ({ args }) => chatSettingsUpdateSchema.parse(args),
  run: ({ userId, args: update }) => updateChatSettings({ userId, update }),
});
