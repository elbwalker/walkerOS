import './support/version.js';

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { FlowRuntime } from '../runtime/types.js';
import { createWalkerOSMcpServer } from '../server.js';
import { structured } from './support/tool-result.js';

jest.mock('@walkeros/cli', () => ({}));

// A real client handshake fires the telemetry hook; keep it inert.
jest.mock('../telemetry.js', () => ({
  createMcpEmitter: jest.fn(async () => ({
    emitStart: jest.fn(async () => undefined),
    emitInvoke: jest.fn(async () => undefined),
    emitError: jest.fn(async () => undefined),
  })),
}));

const flow = {
  $schema: 'https://walkeros.io/schema/flow/v4.json',
  version: 4,
  variables: { currency: 'EUR' },
  flows: {
    default: {
      config: { platform: 'web' },
      destinations: {
        demo: { examples: { purchase: { in: { name: 'order complete' } } } },
      },
    },
  },
};

const runtime: FlowRuntime = {
  load: async () => flow,
  bundle: async () => undefined,
  simulate: async () => ({
    step: 'transformer',
    name: 'demo',
    events: [],
    calls: [],
    duration: 1,
  }),
};

/**
 * A client that listed the tools checks every answer against the published
 * output schema, and `callTool` rejects when they don't match.
 */
async function connectedClient(): Promise<Client> {
  const server = createWalkerOSMcpServer({ runtime, version: '0.0.0' });
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '0' });
  await Promise.all([
    server.connect(serverTransport),
    client.connect(clientTransport),
  ]);
  await client.listTools();
  return client;
}

describe('structured content matches the published output schema', () => {
  it.each([
    ['flow_load', { platform: 'web' }],
    ['flow_load', { source: 'flow.json' }],
    ['flow_bundle', { configPath: 'flow.json' }],
    [
      'flow_simulate',
      {
        configPath: 'flow.json',
        step: 'transformer.demo',
        event: { name: 'page view' },
      },
    ],
    ['flow_examples', { configPath: 'flow.json' }],
  ])('%s %j', async (name, args) => {
    const client = await connectedClient();
    const result = await client.callTool({ name, arguments: args });

    expect(result.isError).toBeFalsy();
    expect(structured(result)._hints).toBeDefined();
  });
});
