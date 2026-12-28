import type { Ingest, Transformer } from '@walkeros/core';
import { createTrigger } from '../examples/trigger';
import { sourceLambda } from '../index';
import { buildScope } from '../scope';
import { createMockEventV1, createMockEventV2 } from './fixtures';

const body = JSON.stringify({ name: 'page view' });
const headers = {
  Host: 'x.example',
  'User-Agent': 'UA',
  'X-Forwarded-Proto': 'https',
};

// The same logical request in both API Gateway envelopes.
const v1 = createMockEventV1('POST', body, { a: '1' }, headers);
const v2 = createMockEventV2('POST', body, 'a=1', {
  host: 'x.example',
  'user-agent': 'UA',
  'x-forwarded-proto': 'https',
});

describe('buildScope', () => {
  it.each([
    ['v1', v1],
    ['v2', v2],
  ])('%s produces the same scope', (_, event) => {
    expect(buildScope(event)).toEqual({
      method: 'POST',
      url: 'https://x.example/collect?a=1',
      path: '/collect',
      query: { a: '1' },
      headers: {
        host: 'x.example',
        'user-agent': 'UA',
        'x-forwarded-proto': 'https',
      },
      body: { name: 'page view' },
      rawBody: body,
      ip: '127.0.0.1',
      raw: event,
    });
  });

  it('decodes a base64 body', () => {
    const event = createMockEventV2(
      'POST',
      Buffer.from(body).toString('base64'),
      '',
      headers,
    );
    event.isBase64Encoded = true;

    expect(buildScope(event).body).toEqual({ name: 'page view' });
  });

  it('joins repeated v1 headers instead of keeping only the last', () => {
    const event = createMockEventV1('POST', body, undefined, headers);
    event.multiValueHeaders = { 'X-Forwarded-For': ['1.2.3.4', '5.6.7.8'] };

    expect(buildScope(event).headers['x-forwarded-for']).toBe(
      '1.2.3.4, 5.6.7.8',
    );
  });

  it('joins repeated v1 query keys instead of keeping only the last', () => {
    const event = createMockEventV1('POST', body, { a: '2' }, headers);
    event.multiValueQueryStringParameters = { a: ['1', '2'] };

    expect(buildScope(event).query.a).toBe('1,2');
  });
});

// Re-serialising this body would lose the `1.0`.
const JSON_TEXT = '{"name":"Schmöller 😀","n":1.0}';

const base64 = (text: string) => Buffer.from(text).toString('base64');

/** The ingest one POST to a started source hands to its before chain. */
async function ingestFor(
  body: string,
  isBase64Encoded: boolean,
): Promise<Ingest> {
  const ingests: Ingest[] = [];
  const spy: Transformer.Init = async (context) => ({
    type: 'spy',
    config: context.config,
    push: async (_event, ctx) => {
      ingests.push(ctx.ingest);
      return { event: { name: 'page view' } };
    },
  });
  const instance = await createTrigger({
    sources: {
      lambda: {
        code: sourceLambda,
        before: 'spy',
        config: { ingest: { map: { rawBody: { key: 'rawBody' } } } },
      },
    },
    transformers: { spy: { code: spy } },
  });
  const result = await instance.trigger()({
    ...createMockEventV2('POST', body),
    isBase64Encoded,
  });
  expect(result.statusCode).toBe(200);
  expect(ingests).toHaveLength(1);
  return ingests[0];
}

describe('ingest.rawBody', () => {
  it.each([
    ['a JSON body', JSON_TEXT, false, JSON_TEXT],
    ['an unparseable text', 'Schmöller 😀 {', false, 'Schmöller 😀 {'],
    ['a base64 JSON body', base64(JSON_TEXT), true, JSON_TEXT],
    ['a base64 text', base64('Schmöller 😀 {'), true, 'Schmöller 😀 {'],
  ])('is the text as sent for %s', async (_label, body, encoded, expected) => {
    expect((await ingestFor(body, encoded)).rawBody).toBe(expected);
  });

  // The source answers an empty body with 400, so no ingest exists to read.
  it.each([
    ['is empty', '', false],
    ['is flagged base64 and does not decode', '!!!not-base64!!!', true],
  ])('is absent when the body %s', (_label, body, isBase64Encoded) => {
    const event = { ...createMockEventV2('POST', body), isBase64Encoded };
    const scope = buildScope(event);

    expect(scope).not.toHaveProperty('rawBody');
    expect(scope.body).toBe(body);
  });
});
