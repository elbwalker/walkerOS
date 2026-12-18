import { startFlow } from '@walkeros/collector';
import type { Logger } from '@walkeros/core';
import { getEvent, Level } from '@walkeros/core';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import destinationPiano from '..';
import type { Env } from '../types';

const SCRIPT_SRC = 'https://tag.aticdn.net/piano-analytics.js';

/** The script `loadVendor` added, once the first push initialized the destination. */
async function injected(src: string): Promise<Element | null> {
  for (let tick = 0; tick < 50; tick++) {
    const script = document.querySelector(`script[src="${src}"]`);
    if (script) return script;
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
  return null;
}

describe('piano script', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  test('a script that failed to load fails the pushes with vendor-not-loaded', async () => {
    const sendEvent = jest.fn();
    const env: Env = {
      window: {
        pa: { setConfigurations: jest.fn(), sendEvent, sendEvents: jest.fn() },
      },
    };
    const { elb } = await startFlow({
      destinations: {
        piano: {
          code: { ...destinationPiano, env },
          config: {
            loadScript: true,
            timeout: 1000,
            settings: { site: 1, collectDomain: 'https://example.pa-cd.com' },
          },
        },
      },
    });

    const pushed = elb(getEvent());
    (await injected(SCRIPT_SRC))?.dispatchEvent(new Event('error'));
    const result = await pushed;

    expect(result.ok).toBe(false);
    expect(result.failed?.piano?.reason).toMatchObject({
      code: 'vendor-not-loaded',
    });
    expect(sendEvent).not.toHaveBeenCalled();
  });

  describe('settings.options at the SDK start', () => {
    const options = {
      privacyDefaultMode: 'exempt',
      cookieDomain: '.example.com',
    };

    async function run(loadScript: boolean) {
      const lines: Array<[Logger.Level, string]> = [];
      const document = mockScriptDocument();
      const env: Env = {
        window: {
          pa: {
            setConfigurations: jest.fn(),
            sendEvent: jest.fn(),
            sendEvents: jest.fn(),
          },
        },
        document,
      };
      const { elb } = await startFlow({
        logger: {
          level: 'WARN',
          handler: (level, message) => {
            lines.push([level, message]);
          },
        },
        destinations: {
          piano: {
            code: { ...destinationPiano, env },
            config: {
              loadScript,
              settings: {
                site: 1,
                collectDomain: 'https://example.pa-cd.com',
                options,
              },
            },
          },
        },
      });
      const result = await elb(getEvent());
      const config = document
        .querySelectorAll('script')
        .map((script) => script.getAttribute('data-config'));
      const warnings = lines
        .filter(([level]) => level === Level.WARN)
        .map(([, message]) => message);
      return { ok: result.ok, config, warnings };
    }

    test('loadScript passes them as the script data-config', async () => {
      const { ok, config, warnings } = await run(true);

      expect(ok).toBe(true);
      expect(config.map((text) => JSON.parse(text ?? 'null'))).toEqual([
        options,
      ]);
      expect(warnings).toEqual([]);
    });

    test('without loadScript one WARN names window._pac', async () => {
      const { ok, config, warnings } = await run(false);

      expect(ok).toBe(true);
      expect(config).toEqual([]);
      expect(warnings).toEqual([
        'Piano settings.options apply at the SDK start only with loadScript: without it, set them in window._pac before the SDK loads',
      ]);
    });
  });
});
