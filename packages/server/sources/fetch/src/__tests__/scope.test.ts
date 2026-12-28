import { startFlow } from '@walkeros/collector';
import { getByPath, Source } from '@walkeros/core';
import type { Ingest, Transformer } from '@walkeros/core';
import { sourceFetch } from '../index';
import { buildScope } from '../scope';
import type { Types } from '../types';

const request = () =>
  new Request('https://x.example/collect?a=1&a=2', {
    method: 'POST',
    headers: { 'User-Agent': 'UA', 'Content-Type': 'application/json' },
  });

describe('buildScope', () => {
  it('maps a fetch request onto the scope contract', () => {
    const req = request();

    expect(buildScope(req, { name: 'page view' })).toEqual({
      method: 'POST',
      url: 'https://x.example/collect?a=1&a=2',
      path: '/collect',
      query: { a: '1,2' },
      headers: { 'user-agent': 'UA', 'content-type': 'application/json' },
      body: { name: 'page view' },
      raw: req,
    });
  });

  // The assertion that would have caught the original defect: a Headers
  // instance tags as [object Headers], which getByPath refuses to descend, so
  // every `key` mapping on this source resolved undefined.
  it.each([
    ['headers.user-agent', 'UA'],
    ['method', 'POST'],
    ['path', '/collect'],
    ['query.a', '1,2'],
  ])('resolves %s by path, which the raw Request cannot', (path, expected) => {
    const req = request();

    expect(getByPath(buildScope(req, undefined), path)).toBe(expected);
    expect(getByPath(req, path)).toBeUndefined();
  });

  it('reports no ip, because the platform supplies none', () => {
    expect(buildScope(request(), undefined).ip).toBeUndefined();
  });

  it('carries the Request itself as raw, so fn mappings can still reach it', () => {
    const req = request();
    expect(buildScope(req, undefined).raw).toBe(req);
  });
});

// Re-serialising this body would lose the `1.0`.
const JSON_TEXT = '{"name":"Schmöller 😀","n":1.0}';

/** The ingest one POST to a started source hands to its before chain. */
async function ingestFor(body: string): Promise<Ingest> {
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
      fetch: {
        code: sourceFetch,
        before: 'spy',
        config: { ingest: { map: { rawBody: { key: 'rawBody' } } } },
      },
    },
    transformers: { spy: { code: spy } },
  });
  const response = await Source.getSource<Types>(collector, 'fetch').push(
    new Request('https://x.example/collect', { method: 'POST', body }),
  );
  expect(response.status).toBe(200);
  expect(ingests).toHaveLength(1);
  return ingests[0];
}

describe('ingest.rawBody', () => {
  it.each([
    ['a JSON body', JSON_TEXT, JSON_TEXT],
    ['an unparseable text', 'Schmöller 😀 {', 'Schmöller 😀 {'],
    ['an empty body', '', undefined],
  ])('is the text as sent for %s', async (_label, body, expected) => {
    expect((await ingestFor(body)).rawBody).toBe(expected);
  });
});
