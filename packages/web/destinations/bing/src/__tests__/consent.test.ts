import type { Tag } from '../types';
import { examples } from '../dev';
import { event, microsoft, named, start, wait } from './tag';

const consent = { marketing: true };
const ti = examples.minimal.settings.tagId;

beforeEach(() => {
  jest.useRealTimers();
});

describe('consent', () => {
  it('tells the tag the consent before the first event', async () => {
    const { UET, sent } = microsoft(0);
    const { elb } = await start(UET, { consent });

    await elb(event('held'));
    expect(sent).toEqual([]);
    await elb('walker consent', { marketing: true });

    expect(sent).toEqual([
      ['consent', 'update', { ad_storage: 'granted' }],
      ['event', 'order complete', { event_id: 'held' }],
    ]);
  });

  it('tells the tag a withdrawal and a new grant, each before the events after it', async () => {
    const { UET, sent } = microsoft(0);
    const { elb } = await start(UET, { consent });

    await elb('walker consent', { marketing: true });
    await elb(event('a'));
    await elb('walker consent', { marketing: false });
    await elb(event('held'));
    expect(named(sent)).toEqual(['granted', 'a', 'denied']);

    await elb('walker consent', { marketing: true });
    expect(named(sent)).toEqual(['granted', 'a', 'denied', 'granted', 'held']);
  });

  it('tells a tag that still starts at once and sends nothing that happens after it', async () => {
    const { UET, sent } = microsoft(150);
    const { elb } = await start(UET, { consent });
    await elb('walker consent', { marketing: true });

    const before = elb(event('before'));
    await wait(30);
    await elb('walker consent', { marketing: false });
    const after = await elb(event('after'));
    await before;

    // An event is sent under the consent that was current when it happened
    expect(named(sent)).toEqual(['granted', 'denied', 'before']);
    expect(after.queued?.bing).toBeDefined();
  });

  it('sends one signal for the same answer', async () => {
    const { UET, sent } = microsoft(0);
    const { elb } = await start(UET, { consent });

    await elb('walker consent', { marketing: true });
    await elb(event('a'));
    await elb('walker consent', { marketing: true });
    await elb('walker consent', { analytics: true });

    expect(named(sent)).toEqual(['granted', 'a']);
  });

  it("switches Microsoft's reading of Google's consent state off", async () => {
    const { UET, options } = microsoft(0);
    const { elb } = await start(UET, { consent });

    await elb('walker consent', { marketing: true });
    await elb(event('a'));

    expect(options).toEqual([
      { ti, disableAutoPageView: true, enableAutoConsent: false, q: [] },
    ]);
  });

  it('leaves it on and sends no signal without config.consent', async () => {
    const { UET, sent, options } = microsoft(0);
    const { elb } = await start(UET);

    await elb('walker consent', { marketing: true });
    await elb(event('a'));

    expect(options).toEqual([{ ti, disableAutoPageView: true, q: [] }]);
    expect(named(sent)).toEqual(['a']);
  });

  it('sends no event when the tag does not take the grant', async () => {
    const sent: unknown[][] = [];
    class UET implements Tag {
      push(...call: unknown[]) {
        if (call[0] === 'consent') throw 'refused';
        sent.push(call);
      }
    }
    const { elb } = await start(UET, { consent });
    await elb('walker consent', { marketing: true });

    await elb(event('a'));
    const second = await elb(event('b'));

    expect(second.failed?.bing).toBeDefined();
    expect(sent).toEqual([]);
  });

  it('reports a withdrawal the tag does not take', async () => {
    class UET implements Tag {
      push(...call: unknown[]) {
        if (JSON.stringify(call).includes('denied')) throw 'refused';
      }
    }
    const { elb, lines } = await start(UET, { consent });
    await elb('walker consent', { marketing: true });
    await elb(event('a'));

    await elb('walker consent', { marketing: false });

    expect(lines).toEqual([
      expect.objectContaining({ level: 'ERROR', code: 'consent-not-applied' }),
    ]);
  });
});
