import type { Request } from 'express';
import type { Ingest, Mapping, Transformer } from '@walkeros/core';
import { examples } from '../dev';
import { sourceExpress } from '../index';
import { buildScope } from '../scope';

// Express Request is a framework interface too large to mock structurally;
// this confined test-double cast is the sanctioned express-harness boundary
// (cf. concurrent-requests.test.ts).
const stubRequest = (overrides: Partial<Request>): Request =>
  ({
    method: 'POST',
    protocol: 'https',
    originalUrl: '/collect?a=1&a=2',
    path: '/collect',
    ip: '203.0.113.7',
    headers: { Host: 'x.example', 'User-Agent': 'UA' },
    body: { name: 'page view' },
    get: (name: string) =>
      name.toLowerCase() === 'host' ? 'x.example' : undefined,
    ...overrides,
  }) as unknown as Request;

describe('buildScope', () => {
  it('maps an express request onto the scope contract', () => {
    expect(buildScope(stubRequest({}))).toEqual({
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

  it('carries the request itself as raw', () => {
    const req = stubRequest({});
    expect(buildScope(req).raw).toBe(req);
  });

  it.each([
    [
      'a JSON text body as its value',
      '{"name":"page view"}',
      { name: 'page view' },
    ],
    [
      'a non-JSON text body unchanged',
      'en=page_view\nen=scroll',
      'en=page_view\nen=scroll',
    ],
  ])('resolves %s', (_label, body, expected) => {
    expect(buildScope(stubRequest({ body })).body).toEqual(expected);
  });

  it('omits ip when the platform reports none', () => {
    expect(buildScope(stubRequest({ ip: undefined })).ip).toBeUndefined();
  });

  it('yields an empty url when there is no host', () => {
    const scope = buildScope(
      stubRequest({ headers: {}, get: () => undefined }),
    );
    expect(scope.url).toBe('');
  });

  it('tolerates a request without a get function', () => {
    const req = {
      method: 'POST',
      url: '/collect',
      headers: { 'content-type': 'application/json' },
      body: { name: 'page view' },
    } as unknown as Request;

    expect(buildScope(req)).toEqual({
      method: 'POST',
      url: '',
      path: '/collect',
      query: {},
      headers: { 'content-type': 'application/json' },
      body: { name: 'page view' },
      raw: req,
    });
  });
});

// Re-serialising this body would lose the `1.0`.
const JSON_TEXT = '{"name":"Schmöller 😀","n":1.0}';

describe('ingest.rawBody', () => {
  /** The ingest one POST to a started source hands to its before chain. */
  const ingestFor = async (
    map: Mapping.Map,
    contentType: string,
    body: string,
  ): Promise<Ingest> => {
    const ingests: Ingest[] = [];
    const spy: Transformer.Init = async (context) => ({
      type: 'spy',
      config: context.config,
      push: async (_event, ctx) => {
        ingests.push(ctx.ingest);
        return { event: { name: 'page view' } };
      },
    });
    const instance = await examples.createTrigger({
      sources: {
        express: {
          code: sourceExpress,
          before: 'spy',
          config: { async: false, ingest: { map } },
        },
      },
      transformers: { spy: { code: spy } },
    });
    try {
      const result = await instance.trigger()({
        method: 'POST',
        path: '/collect',
        headers: { 'Content-Type': contentType },
        body,
      });
      expect(result.status).toBe(200);
    } finally {
      await instance.flow?.collector.command('shutdown');
    }
    expect(ingests).toHaveLength(1);
    return ingests[0];
  };

  it.each([
    ['a JSON body', 'application/json', JSON_TEXT, JSON_TEXT],
    ['an unparseable text', 'text/plain', 'Schmöller 😀 {', 'Schmöller 😀 {'],
    ['an empty body', 'application/json', '', undefined],
  ])('is the text as sent for %s', async (_label, type, body, expected) => {
    const ingest = await ingestFor({ rawBody: { key: 'rawBody' } }, type, body);

    expect(ingest.rawBody).toBe(expected);
  });

  it('is absent when config.ingest does not map it', async () => {
    const ingest = await ingestFor(
      { path: { key: 'path' } },
      'application/json',
      JSON_TEXT,
    );

    expect(ingest.path).toBe('/collect');
    expect(ingest).not.toHaveProperty('rawBody');
  });
});
