import { startFlow } from '@walkeros/collector';
import { Source } from '@walkeros/core';
import type { Ingest, Transformer } from '@walkeros/core';
import { sourceCloudFunction } from '../index';
import { buildScope } from '../scope';
import type { Request, Response, Types } from '../types';

const stubRequest = (overrides: Partial<Request> = {}): Request => ({
  method: 'POST',
  originalUrl: '/collect?a=1&a=2',
  path: '/collect',
  protocol: 'https',
  ip: '203.0.113.7',
  headers: { Host: 'x.example', 'User-Agent': 'UA' },
  body: { name: 'page view' },
  get: (name: string) =>
    name.toLowerCase() === 'host' ? 'x.example' : undefined,
  ...overrides,
});

describe('buildScope', () => {
  it('maps a cloud function request onto the scope contract', () => {
    expect(buildScope(stubRequest())).toEqual({
      method: 'POST',
      url: 'https://x.example/collect?a=1&a=2',
      path: '/collect',
      query: { a: '1,2' },
      headers: { host: 'x.example', 'user-agent': 'UA' },
      body: { name: 'page view' },
      ip: '203.0.113.7',
      raw: expect.anything(),
    });
  });

  it('parses a sendBeacon text/plain body into an object', () => {
    const scope = buildScope(
      stubRequest({
        headers: { 'content-type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify({ name: 'page view' }),
      }),
    );

    expect(scope.body).toEqual({ name: 'page view' });
  });

  it('leaves an unparseable body as the raw string', () => {
    expect(buildScope(stubRequest({ body: 'not json' })).body).toBe('not json');
  });

  it('carries the request itself as raw', () => {
    const req = stubRequest();
    expect(buildScope(req).raw).toBe(req);
  });
});

// Re-serialising this body would lose the `1.0`.
const JSON_TEXT = '{"name":"Schmöller 😀","n":1.0}';

/** The ingest one POST to a started source hands to its before chain. */
async function ingestFor(body: unknown, sent: string): Promise<Ingest> {
  const ingests: Ingest[] = [];
  const spy: Transformer.Init = async (context) => ({
    type: 'spy',
    config: context.config,
    push: async (_event, ctx) => {
      ingests.push(ctx.ingest);
      return { event: { name: 'page view' } };
    },
  });
  const { collector } = await startFlow({
    sources: {
      cloudfunction: {
        code: sourceCloudFunction,
        before: 'spy',
        config: { ingest: { map: { rawBody: { key: 'rawBody' } } } },
      },
    },
    transformers: { spy: { code: spy } },
  });
  const res: Response = {
    status: () => res,
    json: () => res,
    send: () => res,
    set: () => res,
  };
  // The Functions Framework sets rawBody to the received bytes.
  const req = stubRequest({ body, rawBody: Buffer.from(sent) });
  await Source.getSource<Types>(collector, 'cloudfunction').push(req, res);
  expect(ingests).toHaveLength(1);
  return ingests[0];
}

describe('ingest.rawBody', () => {
  it.each([
    ['a JSON body', JSON.parse(JSON_TEXT), JSON_TEXT, JSON_TEXT],
    [
      'an unparseable text',
      'Schmöller 😀 {',
      'Schmöller 😀 {',
      'Schmöller 😀 {',
    ],
    ['an empty body', {}, '', undefined],
  ])('is the text as sent for %s', async (_label, body, sent, expected) => {
    expect((await ingestFor(body, sent)).rawBody).toBe(expected);
  });
});
