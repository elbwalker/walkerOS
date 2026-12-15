import { startFlow } from '@walkeros/collector';
import type { WalkerOS } from '@walkeros/core';
import { getEvent } from '@walkeros/core';
import { mockScriptDocument } from '@walkeros/web-core/dev';
import destinationPiano from '..';
import type { Env, PianoAnalytics } from '../types';

const A = { site: 1, collectDomain: 'https://a.pa-cd.com' };
const B = { site: 2, collectDomain: 'https://b.pa-cd.com' };

/**
 * One page's pa as Piano's SDK runs it: setConfigurations changes the page
 * configuration, and each event is built from its own copy of it, which
 * options.onBeforeBuild may change before the request goes to
 * `<collectDomain>` for `<site>`.
 */
function pageEnv() {
  const sent: Record<string, unknown[][]> = {};
  let page: WalkerOS.AnyObject = {};
  const pa: PianoAnalytics = {
    setConfigurations: (configurations) => {
      page = { ...page, ...configurations };
    },
    sendEvent: (name, data, options) => {
      const event = { ...page };
      const model = {
        setConfiguration: (key: string, value: unknown) => {
          event[key] = value;
        },
      };
      const build = () => {
        (sent[`${event.collectDomain} ${event.site}`] ||= []).push([
          name,
          data,
        ]);
      };
      if (options?.onBeforeBuild) options.onBeforeBuild(pa, model, build);
      else build();
    },
    sendEvents: () => {},
  };
  const env: Env = { window: { pa }, document: mockScriptDocument() };
  return { env, sent };
}

describe('piano sites', () => {
  beforeEach(() => {
    jest.useRealTimers();
  });

  it('two destinations with two accounts each send only to their own', async () => {
    const { env, sent } = pageEnv();
    const { elb } = await startFlow({
      destinations: {
        a: {
          code: { ...destinationPiano, env },
          config: {
            settings: A,
            mapping: {
              page: {
                view: {
                  name: 'page.display',
                  data: { map: { page: 'data.title' } },
                },
              },
            },
          },
        },
        b: { code: { ...destinationPiano, env }, config: { settings: B } },
      },
    });

    expect((await elb(getEvent('page view'))).ok).toBe(true);
    expect(sent).toEqual({
      'https://a.pa-cd.com 1': [
        ['page.display', { page: 'walkerOS documentation' }],
      ],
      'https://b.pa-cd.com 2': [['page view', {}]],
    });
  });

  it('a second destination with other options fails with config and the first keeps sending', async () => {
    const { env, sent } = pageEnv();
    const { elb } = await startFlow({
      destinations: {
        a: { code: { ...destinationPiano, env }, config: { settings: A } },
        b: {
          code: { ...destinationPiano, env },
          config: {
            settings: { ...B, options: { enableUTMTracking: false } },
          },
        },
      },
    });

    const result = await elb(getEvent('page view'));

    expect(Object.keys(result.done ?? {})).toEqual(['a']);
    expect(result.failed?.b?.reason).toMatchObject({
      code: 'config',
      message:
        'piano already runs on this page for every site with other options',
    });
    expect(sent).toEqual({ 'https://a.pa-cd.com 1': [['page view', {}]] });
  });
});
