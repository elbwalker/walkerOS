/**
 * @jest-environment node
 */
import { fetchPackageSchema, fetchPackage } from '..';

const mockFetch = jest.fn();
global.fetch = mockFetch;

const jsonResponse = (body: unknown) => new Response(JSON.stringify(body));

describe('fetchPackageSchema', () => {
  beforeEach(() => jest.clearAllMocks());

  it('should fetch package.json then walkerOS.json and return info', async () => {
    const mockPkgJson = {
      name: '@walkeros/web-destination-snowplow',
      version: '0.0.12',
      walkerOS: { type: 'destination', platform: 'web' },
    };
    const mockWalkerOSJson = {
      $meta: {
        package: '@walkeros/web-destination-snowplow',
        version: '0.0.12',
        type: 'destination',
        platform: 'web',
      },
      schemas: { settings: { type: 'object', properties: {} } },
      examples: { mapping: {} },
    };

    mockFetch
      .mockResolvedValueOnce(jsonResponse(mockPkgJson))
      .mockResolvedValueOnce(jsonResponse(mockWalkerOSJson));

    const result = await fetchPackageSchema(
      '@walkeros/web-destination-snowplow',
    );

    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(mockFetch).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining(
        'cdn.jsdelivr.net/npm/@walkeros/web-destination-snowplow@latest/package.json',
      ),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(mockFetch).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('dist/walkerOS.json'),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );

    expect(result.packageName).toBe('@walkeros/web-destination-snowplow');
    expect(result.version).toBe('0.0.12');
    expect(result.type).toBe('destination');
    expect(result.platform).toEqual(['web']);
    expect(result.schemas).toEqual(mockWalkerOSJson.schemas);
    expect(result.examples).toEqual(mockWalkerOSJson.examples);
  });

  it('should always use convention path dist/walkerOS.json', async () => {
    mockFetch
      .mockResolvedValueOnce(
        jsonResponse({ name: 'some-pkg', version: '1.0.0' }),
      )
      .mockResolvedValueOnce(jsonResponse({ schemas: { settings: {} } }));

    await fetchPackageSchema('some-pkg');

    expect(mockFetch).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('dist/walkerOS.json'),
      expect.any(Object),
    );
  });

  it('should throw when package not found', async () => {
    mockFetch.mockResolvedValueOnce({ ok: false, status: 404 });

    await expect(fetchPackageSchema('nonexistent')).rejects.toThrow('HTTP 404');
  });

  it('should throw when walkerOS.json not found', async () => {
    mockFetch
      .mockResolvedValueOnce(jsonResponse({ name: 'pkg', version: '1.0.0' }))
      .mockResolvedValueOnce({ ok: false, status: 404 });

    await expect(fetchPackageSchema('pkg')).rejects.toThrow('HTTP 404');
  });

  it('should support version parameter', async () => {
    mockFetch
      .mockResolvedValueOnce(jsonResponse({ name: 'pkg', version: '2.0.0' }))
      .mockResolvedValueOnce(jsonResponse({ schemas: {} }));

    await fetchPackageSchema('pkg', { version: '2.0.0' });

    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('pkg@2.0.0'),
      expect.any(Object),
    );
  });

  it('should return empty objects when schemas/examples are missing', async () => {
    mockFetch
      .mockResolvedValueOnce(jsonResponse({ name: 'pkg', version: '1.0.0' }))
      .mockResolvedValueOnce(jsonResponse({}));

    const result = await fetchPackageSchema('pkg');
    expect(result.schemas).toEqual({});
    expect(result.examples).toEqual({});
  });

  it('should pass AbortSignal to fetch calls', async () => {
    mockFetch
      .mockResolvedValueOnce(jsonResponse({ name: 'pkg', version: '1.0.0' }))
      .mockResolvedValueOnce(jsonResponse({ schemas: {} }));

    await fetchPackageSchema('pkg', { timeout: 5000 });

    // Both fetch calls should receive an AbortSignal
    for (const call of mockFetch.mock.calls) {
      expect(call[1]).toEqual(
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );
    }
  });
});

describe('fetchPackage', () => {
  beforeEach(() => jest.clearAllMocks());

  const mockPkgJson = {
    name: '@walkeros/web-destination-gtag',
    version: '2.1.1',
    description: 'Google gtag destination',
  };

  const mockWalkerOSJson = {
    $meta: { type: 'destination', platform: 'web' },
    schemas: { settings: { type: 'object' } },
    examples: {
      step: {
        purchase: { description: 'GA4 purchase', in: {}, out: [] },
        pageView: { in: {}, out: [] },
      },
    },
    hints: {
      'consent-mode': { text: 'Consent Mode v2 enabled by default' },
    },
  };

  function setupMocks() {
    mockFetch
      .mockResolvedValueOnce(jsonResponse(mockPkgJson))
      .mockResolvedValueOnce(jsonResponse(mockWalkerOSJson));
  }

  it('should return full package info with summaries', async () => {
    setupMocks();
    const result = await fetchPackage('@walkeros/web-destination-gtag');
    expect(result.packageName).toBe('@walkeros/web-destination-gtag');
    expect(result.version).toBe('2.1.1');
    expect(result.description).toBe('Google gtag destination');
    expect(result.type).toBe('destination');
    expect(result.platform).toEqual(['web']);
    expect(result.schemas).toEqual({ settings: { type: 'object' } });
    expect(result.examples).toBeDefined();
    expect(result.hints).toBeDefined();
  });

  it('should extract hint keys', async () => {
    setupMocks();
    const result = await fetchPackage('@walkeros/web-destination-gtag');
    expect(result.hintKeys).toEqual(['consent-mode']);
  });

  it('should extract example summaries with descriptions', async () => {
    setupMocks();
    const result = await fetchPackage('@walkeros/web-destination-gtag');
    expect(result.exampleSummaries).toEqual([
      { name: 'purchase', description: 'GA4 purchase' },
      { name: 'pageView' },
    ]);
  });

  it('should throw when walkerOS.json not found', async () => {
    mockFetch
      .mockResolvedValueOnce(jsonResponse(mockPkgJson))
      .mockResolvedValueOnce({ ok: false, status: 404 });
    await expect(
      fetchPackage('@walkeros/web-destination-gtag'),
    ).rejects.toThrow('HTTP 404');
  });

  it('should extract docs and source from $meta', async () => {
    mockFetch
      .mockResolvedValueOnce(jsonResponse(mockPkgJson))
      .mockResolvedValueOnce(
        jsonResponse({
          $meta: {
            docs: 'https://www.walkeros.io/docs/destinations/web/gtag',
            source:
              'https://github.com/elbwalker/walkerOS/tree/main/packages/web/destinations/gtag/src',
          },
          schemas: {},
        }),
      );
    const result = await fetchPackage('@walkeros/web-destination-gtag');
    expect(result.docs).toBe(
      'https://www.walkeros.io/docs/destinations/web/gtag',
    );
    expect(result.source).toBe(
      'https://github.com/elbwalker/walkerOS/tree/main/packages/web/destinations/gtag/src',
    );
  });

  it('should handle missing hints and examples', async () => {
    mockFetch
      .mockResolvedValueOnce(jsonResponse(mockPkgJson))
      .mockResolvedValueOnce(jsonResponse({ $meta: {}, schemas: {} }));
    const result = await fetchPackage('@walkeros/web-destination-gtag');
    expect(result.hints).toBeUndefined();
    expect(result.examples).toEqual({});
    expect(result.hintKeys).toEqual([]);
    expect(result.exampleSummaries).toEqual([]);
  });

  it('carries exportExamples from walkerOS.json when present', async () => {
    const exportExamples = {
      destinationBigQuery: { env: { push: {} } },
      destinationPubSub: { env: { push: {} } },
    };
    mockFetch
      .mockResolvedValueOnce(jsonResponse(mockPkgJson))
      .mockResolvedValueOnce(
        jsonResponse({ $meta: {}, schemas: {}, exportExamples }),
      );
    const result = await fetchPackage('@walkeros/server-destination-gcp');
    expect(result.exportExamples).toEqual(exportExamples);
  });

  it('omits exportExamples for a single-export package', async () => {
    setupMocks();
    const result = await fetchPackage('@walkeros/web-destination-gtag');
    expect(result.exportExamples).toBeUndefined();
  });

  it('carries exportSchemas and exports from walkerOS.json when present', async () => {
    const exportSchemas = {
      destinationBigQuery: { settings: { type: 'object' } },
      destinationPubSub: { settings: { type: 'object' }, setup: {} },
    };
    const exports = {
      destinationBigQuery: 'BigQuery event storage',
      destinationPubSub: 'Pub/Sub event publishing',
    };
    mockFetch
      .mockResolvedValueOnce(jsonResponse(mockPkgJson))
      .mockResolvedValueOnce(
        jsonResponse({ $meta: { exports }, schemas: {}, exportSchemas }),
      );
    const result = await fetchPackage('@walkeros/server-destination-gcp');
    expect(result.exportSchemas).toEqual(exportSchemas);
    expect(result.exports).toEqual(exports);
  });

  it('omits exportSchemas and exports for a single-export package', async () => {
    setupMocks();
    const result = await fetchPackage('@walkeros/web-destination-gtag');
    expect(result.exportSchemas).toBeUndefined();
    expect(result.exports).toBeUndefined();
  });

  it('attaches X-Walkeros-Client header when client option is set (jsdelivr branch)', async () => {
    setupMocks();
    await fetchPackage('@walkeros/web-destination-gtag', {
      client: 'walkeros-cli/3.4.2',
    });

    expect(mockFetch).toHaveBeenCalledTimes(2);
    for (const call of mockFetch.mock.calls) {
      expect(call[1]).toEqual(
        expect.objectContaining({
          headers: { 'X-Walkeros-Client': 'walkeros-cli/3.4.2' },
        }),
      );
    }
  });

  it('omits headers when client option is not set (jsdelivr branch)', async () => {
    setupMocks();
    await fetchPackage('@walkeros/web-destination-gtag');

    expect(mockFetch).toHaveBeenCalledTimes(2);
    for (const call of mockFetch.mock.calls) {
      const init = call[1] as RequestInit;
      expect(init.headers).toBeUndefined();
    }
  });
});

describe('fetchPackage — baseUrl branch (single round-trip)', () => {
  beforeEach(() => jest.clearAllMocks());

  const mockDetailResponse = {
    package: '@walkeros/web-destination-gtag',
    version: '2.1.1',
    description: 'Google gtag destination',
    type: 'destination',
    platform: ['web'],
    docs: 'https://www.walkeros.io/docs/destinations/web/gtag',
    source:
      'https://github.com/elbwalker/walkerOS/tree/main/packages/web/destinations/gtag/src',
    schemas: {
      settings: { type: 'object' },
      config: { type: 'object' },
    },
    hints: {
      'consent-mode': { text: 'Consent Mode v2 enabled by default' },
    },
    hintKeys: ['consent-mode'],
    exampleSummaries: [
      { name: 'purchase', description: 'GA4 purchase' },
      { name: 'pageView' },
    ],
    examples: {
      step: {
        purchase: { description: 'GA4 purchase', in: {}, out: [] },
        pageView: { in: {}, out: [] },
      },
    },
  };

  function setupDetailMock(
    response: Record<string, unknown> = mockDetailResponse,
  ) {
    mockFetch.mockResolvedValueOnce(jsonResponse(response));
  }

  it('makes a single GET to /api/packages/[name]?expand=all', async () => {
    setupDetailMock();
    await fetchPackage('@walkeros/web-destination-gtag', {
      baseUrl: 'http://app.test',
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch.mock.calls[0][0]).toBe(
      'http://app.test/api/packages/%40walkeros%2Fweb-destination-gtag?version=latest&expand=all',
    );
  });

  it('respects the version option in the request URL', async () => {
    setupDetailMock();
    await fetchPackage('@walkeros/web-destination-gtag', {
      baseUrl: 'http://app.test',
      version: '2.1.1',
    });

    expect(mockFetch.mock.calls[0][0]).toBe(
      'http://app.test/api/packages/%40walkeros%2Fweb-destination-gtag?version=2.1.1&expand=all',
    );
  });

  it('parses the unified response into a WalkerOSPackage', async () => {
    setupDetailMock();
    const result = await fetchPackage('@walkeros/web-destination-gtag', {
      baseUrl: 'http://app.test',
    });

    expect(result.packageName).toBe('@walkeros/web-destination-gtag');
    expect(result.version).toBe('2.1.1');
    expect(result.description).toBe('Google gtag destination');
    expect(result.type).toBe('destination');
    expect(result.platform).toEqual(['web']);
    expect(result.docs).toBe(
      'https://www.walkeros.io/docs/destinations/web/gtag',
    );
    expect(result.source).toBe(
      'https://github.com/elbwalker/walkerOS/tree/main/packages/web/destinations/gtag/src',
    );
    expect(result.schemas).toEqual({
      settings: { type: 'object' },
      config: { type: 'object' },
    });
    expect(result.hints).toEqual({
      'consent-mode': { text: 'Consent Mode v2 enabled by default' },
    });
    expect(result.hintKeys).toEqual(['consent-mode']);
    expect(result.examples).toEqual(mockDetailResponse.examples);
    expect(result.exampleSummaries).toEqual([
      { name: 'purchase', description: 'GA4 purchase' },
      { name: 'pageView' },
    ]);
  });

  it('derives hintKeys from hints when hintKeys is omitted', async () => {
    setupDetailMock({
      package: 'pkg',
      version: '1.0.0',
      platform: ['web'],
      schemas: {},
      hints: { a: { text: 'A' }, b: { text: 'B' } },
      exampleSummaries: [],
    });
    const result = await fetchPackage('pkg', {
      baseUrl: 'http://app.test',
    });
    expect(result.hintKeys.sort()).toEqual(['a', 'b']);
    expect(result.hints).toBeDefined();
  });

  it('handles a minimal response with no hints/examples', async () => {
    setupDetailMock({
      package: 'pkg',
      version: '1.0.0',
      platform: [],
      schemas: {},
      exampleSummaries: [],
    });
    const result = await fetchPackage('pkg', {
      baseUrl: 'http://app.test',
    });
    expect(result.hints).toBeUndefined();
    expect(result.hintKeys).toEqual([]);
    expect(result.examples).toEqual({});
    expect(result.exampleSummaries).toEqual([]);
  });

  it('carries exportExamples from the unified response when present', async () => {
    const exportExamples = { sourceLambda: {}, sourceSqs: {} };
    setupDetailMock({ ...mockDetailResponse, exportExamples });
    const result = await fetchPackage('@walkeros/server-source-aws', {
      baseUrl: 'http://app.test',
    });
    expect(result.exportExamples).toEqual(exportExamples);
  });

  it('carries exportSchemas and exports from the unified response when present', async () => {
    const exportSchemas = {
      sourceLambda: { settings: { type: 'object' } },
      sourceSqs: { settings: { type: 'object' }, setup: {} },
    };
    const exports = { sourceLambda: 'Lambda', sourceSqs: 'SQS' };
    setupDetailMock({ ...mockDetailResponse, exportSchemas, exports });
    const result = await fetchPackage('@walkeros/server-source-aws', {
      baseUrl: 'http://app.test',
    });
    expect(result.exportSchemas).toEqual(exportSchemas);
    expect(result.exports).toEqual(exports);
  });

  it('omits exportSchemas and exports when the unified response has none', async () => {
    setupDetailMock();
    const result = await fetchPackage('@walkeros/web-destination-gtag', {
      baseUrl: 'http://app.test',
    });
    expect(result.exportSchemas).toBeUndefined();
    expect(result.exports).toBeUndefined();
  });

  it('attaches X-Walkeros-Client header on baseUrl branch', async () => {
    setupDetailMock();
    await fetchPackage('@walkeros/web-destination-gtag', {
      baseUrl: 'http://app.test',
      client: 'walkeros-mcp/3.4.2',
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const init = mockFetch.mock.calls[0][1] as RequestInit;
    expect(init.headers).toEqual({
      'X-Walkeros-Client': 'walkeros-mcp/3.4.2',
    });
  });

  it('omits headers when client option is not set', async () => {
    setupDetailMock();
    await fetchPackage('@walkeros/web-destination-gtag', {
      baseUrl: 'http://app.test',
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const init = mockFetch.mock.calls[0][1] as RequestInit;
    expect(init.headers).toBeUndefined();
  });

  it('throws on non-OK responses with HTTP status in the message', async () => {
    mockFetch.mockResolvedValueOnce({ ok: false, status: 404 });
    await expect(
      fetchPackage('@walkeros/x', { baseUrl: 'http://app.test' }),
    ).rejects.toThrow('HTTP 404');
  });
});

describe('fetchPackage, name and version checks', () => {
  beforeEach(() => jest.clearAllMocks());

  const gtag = '@walkeros/web-destination-gtag';
  const longName = 'a'.repeat(215);
  const longVersion = '1'.repeat(101);

  it.each([
    ['__proto__', undefined, 'Invalid package name "__proto__"'],
    ['../x', undefined, 'Invalid package name "../x"'],
    ['@a/b/c', undefined, 'Invalid package name "@a/b/c"'],
    ['a?b', undefined, 'Invalid package name "a?b"'],
    ['', undefined, 'Invalid package name ""'],
    [longName, undefined, `Invalid package name "${longName}"`],
    [gtag, '1/../x', `Invalid version "1/../x" for ${gtag}`],
    [gtag, '1\\x', `Invalid version "1\\x" for ${gtag}`],
    [gtag, '1?x', `Invalid version "1?x" for ${gtag}`],
    [gtag, '1#x', `Invalid version "1#x" for ${gtag}`],
    [gtag, '1%2fx', `Invalid version "1%2fx" for ${gtag}`],
    [gtag, longVersion, `Invalid version "${longVersion}" for ${gtag}`],
  ])(
    'refuses name %j with version %j before any request',
    async (name, version, message) => {
      for (const baseUrl of [undefined, 'http://app.test']) {
        await expect(fetchPackage(name, { version, baseUrl })).rejects.toThrow(
          message,
        );
      }
      expect(mockFetch).not.toHaveBeenCalled();
    },
  );

  it.each(['^4.10.0', '>=4 <5', 'latest', '4.10.0-next-1795597667146'])(
    'requests version %j of an npm package name',
    async (version) => {
      mockFetch
        .mockResolvedValueOnce(jsonResponse({ version: '4.10.0' }))
        .mockResolvedValueOnce(jsonResponse({}));

      await fetchPackage(gtag, { version });

      expect(mockFetch).toHaveBeenNthCalledWith(
        1,
        `https://cdn.jsdelivr.net/npm/${gtag}@${version}/package.json`,
        expect.any(Object),
      );
    },
  );
});

describe('fetchPackage, package file size', () => {
  beforeEach(() => jest.clearAllMocks());

  const limit = 1024 * 1024;
  const message =
    'Failed to fetch https://cdn.jsdelivr.net/npm/pkg@latest/package.json: the body passes 1048576 bytes';

  it('rejects a streamed body one byte past 1 MiB and cancels the stream', async () => {
    const encoder = new TextEncoder();
    const cancel = jest.fn();
    // Left open: only the count can end the read.
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(' '.repeat(limit - 1)));
        controller.enqueue(encoder.encode('{}'));
      },
      cancel,
    });
    mockFetch.mockResolvedValueOnce(new Response(body));

    await expect(fetchPackage('pkg')).rejects.toThrow(message);
    expect(cancel).toHaveBeenCalled();
  });

  it('rejects a declared Content-Length past 1 MiB before reading the body', async () => {
    mockFetch.mockResolvedValueOnce(
      new Response('{}', { headers: { 'content-length': String(limit + 1) } }),
    );

    await expect(fetchPackage('pkg')).rejects.toThrow(message);
  });

  it('parses a body of exactly 1 MiB', async () => {
    const json = JSON.stringify({ version: '1.2.3' });
    mockFetch
      .mockResolvedValueOnce(
        new Response(' '.repeat(limit - json.length) + json),
      )
      .mockResolvedValueOnce(jsonResponse({}));

    const result = await fetchPackage('pkg');

    expect(result.version).toBe('1.2.3');
  });
});
