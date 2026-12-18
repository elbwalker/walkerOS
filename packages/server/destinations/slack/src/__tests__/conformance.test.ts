import path from 'path';
import { conformance } from '@walkeros/collector/dev';
import { destinationSlack } from '..';
import { examples, schemas } from '../dev';

// The Web API runs without env construct the client: keep it on a mock,
// never Slack's endpoint.
jest.mock('@slack/web-api', () => ({
  WebClient: class {
    chat = {
      postMessage: async () => ({ ok: true }),
      postEphemeral: async () => ({ ok: true }),
    };
    conversations = {
      open: async () => ({ ok: true, channel: { id: 'D1' } }),
    };
  },
}));

/** The examples of one mode: its own, and those without settings. */
function examplesOf(mode: 'token' | 'webhookUrl') {
  return Object.fromEntries(
    Object.entries(examples.step).filter(
      ([, example]) => !example.settings || example.settings[mode],
    ),
  );
}

describe('slack conformance', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  const common = {
    env: examples.env,
    schema: schemas.settings,
    minimal: examples.minimal,
    root: path.join(__dirname, '..', '..'),
  };

  it('conforms in webhook mode', async () => {
    await conformance('destination', destinationSlack, {
      ...common,
      profile: 'http',
      examples: examplesOf('webhookUrl'),
      settings: examples.minimal.settings,
    });
  });

  it('conforms in Web API mode', async () => {
    await conformance('destination', destinationSlack, {
      ...common,
      profile: 'sdk-env',
      examples: examplesOf('token'),
      settings: { token: 'xoxb-test', channel: '#alerts' },
    });
  });
});
