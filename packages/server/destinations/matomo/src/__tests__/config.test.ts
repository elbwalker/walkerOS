import type { PartialConfig } from '../types';
import { getConfig } from '../config';

/** What a call throws, or undefined. */
function thrown(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  return undefined;
}

const BASE = { url: 'https://m.example.com/', siteId: '1' };

describe('getConfig', () => {
  it.each<[string, PartialConfig, string]>([
    [
      'missing url and siteId',
      { settings: {} },
      'Config settings url, siteId missing',
    ],
    [
      'a url ending in matomo.php',
      { settings: { url: 'https://m.example.com/matomo.php', siteId: '1' } },
      'settings.url is the Matomo base URL, like https://matomo.example.com/, without matomo.php',
    ],
    [
      'a static siteId that is not a number',
      { settings: { ...BASE, siteId: 'abc' } },
      'settings.siteId is the Matomo site ID, a positive integer like 1',
    ],
    [
      'a static siteId of 0',
      { settings: { ...BASE, siteId: 0 } },
      'settings.siteId is the Matomo site ID, a positive integer like 1',
    ],
    [
      'a static siteId that is not an integer',
      { settings: { ...BASE, siteId: '1.5' } },
      'settings.siteId is the Matomo site ID, a positive integer like 1',
    ],
    [
      'a static url without a scheme',
      { settings: { ...BASE, url: 'matomo.example.com' } },
      'settings.url is the Matomo base URL, an http(s) URL like https://matomo.example.com/',
    ],
    [
      'a static url that is not http(s)',
      { settings: { ...BASE, url: 'ftp://m.example.com/' } },
      'settings.url is the Matomo base URL, an http(s) URL like https://matomo.example.com/',
    ],
    [
      'a static url over http to another host with credentials.token',
      {
        settings: { ...BASE, url: 'http://m.example.com/' },
        credentials: { token: 'T' },
      },
      'settings.url receives credentials.token: https, or http to a loopback host, like https://matomo.example.com/',
    ],
    [
      'a url mapping value without urls',
      { settings: { ...BASE, url: { key: 'ingest.matomo' } } },
      'settings.url as a mapping value resolves to a key of settings.urls: set settings.urls',
    ],
    [
      'a urls value that is not http(s)',
      {
        settings: {
          ...BASE,
          url: { key: 'ingest.matomo' },
          urls: { a: 'https://a.example/', b: 'ftp://b.example/' },
        },
      },
      'settings.urls.b is the Matomo base URL, an http(s) URL like https://matomo.example.com/',
    ],
    [
      'a urls value over http to another host with credentials.token',
      {
        settings: {
          ...BASE,
          url: { key: 'ingest.matomo' },
          urls: { a: 'https://a.example/', b: 'http://b.example/' },
        },
        credentials: { token: 'T' },
      },
      'settings.urls.b receives credentials.token: https, or http to a loopback host, like https://matomo.example.com/',
    ],
    [
      'a urls value ending in matomo.php',
      {
        settings: {
          ...BASE,
          url: { key: 'ingest.matomo' },
          urls: { a: 'https://a.example/matomo.php' },
        },
      },
      'settings.urls.a is the Matomo base URL, like https://matomo.example.com/, without matomo.php',
    ],
    [
      'ip without credentials.token',
      { settings: { ...BASE, ip: 'ingest.ip' } },
      'Matomo records the visitor IP (cip) only with token_auth: set credentials.token, or remove settings.ip',
    ],
  ])('init refuses %s', (_, config, message) => {
    expect(thrown(() => getConfig(config))).toMatchObject({
      code: 'config',
      message,
    });
  });

  it('accepts ip with credentials.token', () => {
    const config = getConfig({
      settings: { ...BASE, ip: 'ingest.ip' },
      credentials: { token: 'T' },
    });
    expect(config.settings.ip).toBe('ingest.ip');
    expect(config.credentials).toEqual({ token: 'T' });
  });

  it('accepts plain http to another host without credentials.token', () => {
    for (const settings of [
      { ...BASE, url: 'http://matomo.internal/' },
      {
        ...BASE,
        url: { key: 'ingest.matomo' },
        urls: { a: 'http://matomo.internal/' },
      },
    ])
      expect(getConfig({ settings }).settings).toEqual(settings);
  });

  it('accepts a value config for siteId and a url key of urls', () => {
    const settings = {
      url: { key: 'ingest.matomo' },
      urls: { a: 'https://a.example/', local: 'http://localhost:8080/' },
      siteId: { key: 'ingest.siteId' },
    };
    expect(
      getConfig({ settings, credentials: { token: 'T' } }).settings,
    ).toEqual(settings);
  });
});
