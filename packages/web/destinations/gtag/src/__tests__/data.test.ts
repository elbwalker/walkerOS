import type { Mapping, WalkerOS } from '@walkeros/core';
import { startFlow } from '@walkeros/collector';
import { clone, getEvent, isObject, isString } from '@walkeros/core';
import { examples } from '../dev';
import { destinationGtag } from '../index';
import type { Env, Rule, Settings } from '../types';

type Tool = 'ga4' | 'ads' | 'gtm';

const tools: Record<Tool, (data?: Mapping.Value) => Settings> = {
  ga4: (data) => ({ ga4: { measurementId: 'G-DATA', data } }),
  ads: (data) => ({ ads: { conversionId: 'AW-DATA', data } }),
  gtm: (data) => ({ gtm: { containerId: 'GTM-DATA', data } }),
};

/** The real destination through a real collector; only the globals record. */
async function run(settings: Settings, rule: Rule, data?: Mapping.Value) {
  const env: Env = clone(examples.env.push);
  const gtag = jest.fn();
  env.window.gtag = gtag;
  env.window.dataLayer = [];
  const { elb } = await startFlow({
    destinations: {
      gtag: {
        code: { ...destinationGtag, env },
        config: { settings, data, mapping: { product: { view: rule } } },
      },
    },
  });
  const result = await elb(
    getEvent('product view', {
      user: { id: 'us3r', email: 'person@example.com' },
    }),
  );
  expect(result.ok).toBe(true);

  const event = (conversion: boolean) =>
    gtag.mock.calls.find(
      ([command, name]) =>
        command === 'event' && (name === 'conversion') === conversion,
    )?.[2];
  const sent: Record<Tool, unknown> = {
    ga4: event(false),
    ads: event(true),
    // Without loadScript only the destination's pushes reach the dataLayer
    gtm: env.window.dataLayer.find(
      (entry) => isObject(entry) && isString(entry.event),
    ),
  };
  return sent;
}

// Google Ads converts only for a rule with a label.
const label = 'label';

describe('gtag data', () => {
  it.each(Object.keys(tools) as Tool[])(
    'keeps a field the rule removes out of %s, also when config.data or its own data maps it',
    async (tool) => {
      const sent = await run(
        tools[tool]({ map: { email: 'user.email' } }),
        { name: 'label', remove: ['email'], settings: { ads: { label } } },
        { map: { id: 'data.id', email: 'user.email' } },
      );

      expect(sent[tool]).toMatchObject({ id: 'ers' });
      expect(sent[tool]).not.toHaveProperty('email');
    },
  );

  it('lets the rule win over config.data for one key', async () => {
    let runs = 0;
    const counted = () => (runs += 1);

    const sent = await run(
      { ...tools.ga4(), ...tools.ads(), ...tools.gtm() },
      {
        name: 'label',
        settings: { ads: { label } },
        data: { map: { item_id: { value: 'r' } } },
      },
      { map: { item_id: { value: 'c' }, counted: { fn: counted } } },
    );

    expect(sent.ga4).toMatchObject({ item_id: 'r' });
    expect(sent.ads).toMatchObject({ item_id: 'r' });
    expect(sent.gtm).toMatchObject({ item_id: 'r' });
    expect(runs).toBe(1);
  });

  it('pushes the event to GTM without a data mapping, less the rule remove', async () => {
    const sent = await run(tools.gtm(), { remove: ['user'] });

    const pushed: WalkerOS.AnyObject = isObject(sent.gtm) ? sent.gtm : {};
    expect(pushed).toMatchObject({ event: 'product view', entity: 'product' });
    expect(pushed).not.toHaveProperty('user');
  });
});
