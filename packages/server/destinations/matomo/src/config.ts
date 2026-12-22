import type { Config, Credentials, PartialConfig, Settings } from './types';
import { isSecureUrl, StepError } from '@walkeros/core';
import { isMissing, toPositiveInteger } from './items';

/** Ends the base URL with exactly one slash, so `${url}matomo.php` is valid. */
export function normalizeUrl(url: string): string {
  return `${url.replace(/\/+$/, '')}/`;
}

/** Whether a URL uses http: or https:, the schemes Matomo's tracker answers on. */
function isHttpUrl(url: string): boolean {
  try {
    const { protocol } = new URL(url);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * A Matomo base URL, not the tracker file, over http(s); one that receives
 * credentials.token takes https, or http to a loopback host. Else `config`.
 */
export function checkUrl(url: string, name: string, token?: string): void {
  if (!isHttpUrl(url))
    throw new StepError(
      `${name} is the Matomo base URL, an http(s) URL like https://matomo.example.com/`,
      { code: 'config' },
    );
  if (token && !isSecureUrl(url))
    throw new StepError(
      `${name} receives credentials.token: https, or http to a loopback host, like https://matomo.example.com/`,
      { code: 'config' },
    );
  if (/\.php\/*$/i.test(url))
    throw new StepError(
      `${name} is the Matomo base URL, like https://matomo.example.com/, without matomo.php`,
      { code: 'config' },
    );
}

/**
 * The settings init refuses, as `config` errors: a missing url or siteId, a
 * static siteId that no event can make valid, a url or urls entry that is no
 * base URL (or, with credentials.token, no secure one), a url value config
 * without urls to pick from, and an ip without the token Matomo requires for
 * cip. A siteId value config is checked per event instead.
 */
export function checkSettings(
  settings: Partial<Settings>,
  credentials?: Credentials,
): asserts settings is Settings {
  const required: Array<'url' | 'siteId'> = ['url', 'siteId'];
  const missing = required.filter((key) => isMissing(settings[key]));
  if (missing.length)
    throw new StepError(`Config settings ${missing.join(', ')} missing`, {
      code: 'config',
    });

  const { siteId, url, urls = {} } = settings;
  const token = credentials?.token;
  if (
    (typeof siteId === 'string' || typeof siteId === 'number') &&
    toPositiveInteger(siteId) === undefined
  )
    throw new StepError(
      'settings.siteId is the Matomo site ID, a positive integer like 1',
      { code: 'config' },
    );

  if (typeof url === 'string') checkUrl(url, 'settings.url', token);
  else if (!Object.keys(urls).length)
    throw new StepError(
      'settings.url as a mapping value resolves to a key of settings.urls: set settings.urls',
      { code: 'config' },
    );
  for (const [key, value] of Object.entries(urls))
    checkUrl(value, `settings.urls.${key}`, token);

  if (settings.ip !== undefined && settings.ip !== false && !token)
    throw new StepError(
      'Matomo records the visitor IP (cip) only with token_auth: set credentials.token, or remove settings.ip',
      { code: 'config' },
    );
}

export function getConfig(partialConfig: PartialConfig = {}): Config {
  const settings = partialConfig.settings || {};
  checkSettings(settings, partialConfig.credentials);
  return { ...partialConfig, settings };
}
