import { AI_PROVIDER } from '@bt/shared/types';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { mapCliFailure } from '@services/ai/cli/cli-errors';
import { APICallError } from 'ai';

jest.mock('@services/ai/connection-failure', () => ({
  isUserFixableEndpointDown: jest.fn(),
  markConnectionRejected: jest.fn(),
  markEndpointUnreachable: jest.fn(),
  markModelNotServed: jest.fn(),
}));

import {
  isUserFixableEndpointDown,
  markConnectionRejected,
  markEndpointUnreachable,
} from '@services/ai/connection-failure';

import { ChatRunFailureError, describeRunFailure } from './run-failure';

const aiClient = { provider: AI_PROVIDER.custom, modelId: 'custom/llama3.2', usingUserKey: true } as never;

const cliClient = { provider: AI_PROVIDER.claudeCode, modelId: 'claude-code/sonnet', usingUserKey: true } as never;

const connectionRefused = new APICallError({
  message: 'Cannot connect',
  url: 'http://localhost:1234',
  requestBodyValues: {},
  isRetryable: true,
});

describe('describeRunFailure', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it.each([
    ['flags the connection when the user can fix the endpoint', true, 1],
    ['leaves the connection alone when the user cannot', false, 0],
  ])('reports an endpoint that is down and %s', async (_name, isFixable, flagged) => {
    jest.mocked(isUserFixableEndpointDown).mockReturnValue(isFixable);

    const failure = await describeRunFailure({ error: connectionRefused, userId: 1, aiClient });

    expect(failure).toEqual({ code: 'endpointDown', messageKey: 'chat.errors.endpointDown' });
    expect(markEndpointUnreachable).toHaveBeenCalledTimes(flagged);
  });

  it('stores the code and key a runner named itself, and flags no connection', async () => {
    const failure = await describeRunFailure({
      error: new ChatRunFailureError({ code: 'cliBusy', messageKey: 'chat.cliBusy' }),
      userId: 1,
      aiClient: cliClient,
    });

    expect(failure).toEqual({ code: 'cliBusy', messageKey: 'chat.cliBusy' });
    expect(markConnectionRejected).not.toHaveBeenCalled();
  });

  it('names an exhausted subscription and leaves the connection alone', async () => {
    const error = mapCliFailure({
      provider: AI_PROVIDER.codex,
      text: 'Your workspace is out of credits. Ask your workspace owner to refill in order to continue.',
      exitCode: 1,
    });

    const failure = await describeRunFailure({ error, userId: 1, aiClient: cliClient });

    expect(failure).toEqual({ code: 'quotaExhausted', messageKey: 'chat.errors.quotaExhausted' });
    expect(markConnectionRejected).not.toHaveBeenCalled();
  });

  it('classifies an unrecognised error as unknown and leaves the connection unflagged', async () => {
    const failure = await describeRunFailure({ error: new Error('something odd'), userId: 1, aiClient });

    expect(failure).toEqual({ code: 'unknown', messageKey: 'chat.errors.unknown' });
    expect(markConnectionRejected).not.toHaveBeenCalled();
  });
});
