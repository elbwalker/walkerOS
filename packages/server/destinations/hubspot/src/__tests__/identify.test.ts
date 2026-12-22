import { createEvent } from '@walkeros/core';
import { flowWith, recording } from './support';

const refused = () =>
  Promise.reject(Object.assign(new Error('Not Found'), { code: 404 }));

const reason = {
  code: 'transport',
  message: 'HubSpot contact update failed',
  status: 404,
  retryable: false,
};

/** Only a login updates the contact. */
const mapping = {
  user: {
    login: {
      settings: {
        identify: {
          map: {
            email: 'user.email',
            properties: { map: { firstname: 'user.firstName' } },
          },
        },
      },
    },
  },
};

const login = createEvent({
  name: 'user login',
  user: { email: 'a@x.com', firstName: 'Ann' },
});
const page = createEvent({ name: 'page view', user: { email: 'b@x.com' } });

describe('hubspot refused contact update', () => {
  it('sends the event, then fails', async () => {
    const { calls, client } = recording(refused);
    const { collector } = await flowWith({ mapping }, client);

    const result = await collector.push(login);

    expect(calls.map(([name]) => name)).toEqual(['update', 'send']);
    expect(result.failed?.hubspot?.reason).toMatchObject(reason);
  });

  it('fails a silent rule', async () => {
    const { calls, client } = recording(refused);
    const { collector } = await flowWith(
      { mapping: { user: { login: { ...mapping.user.login, silent: true } } } },
      client,
    );

    const result = await collector.push(login);

    expect(calls.map(([name]) => name)).toEqual(['update']);
    expect(result.failed?.hubspot?.reason).toMatchObject(reason);
  });

  it('sends a batch whole and fails only its own entry', async () => {
    const { calls, client } = recording(refused);
    const { collector } = await flowWith(
      { mapping, batch: { size: 10, wait: 60_000 } },
      client,
    );

    await collector.push(login);
    await collector.push(page);
    await collector.command('flush');

    expect(calls).toEqual([
      expect.arrayContaining(['update']),
      [
        'batch',
        expect.objectContaining({ email: 'a@x.com' }),
        expect.objectContaining({ email: 'b@x.com' }),
      ],
    ]);
    const { count, failed } = collector.status.destinations.hubspot;
    expect({ count, failed }).toEqual({ count: 1, failed: 1 });
    expect(collector.destinations.hubspot.dlq).toEqual([
      [
        expect.objectContaining({ name: 'user login' }),
        expect.objectContaining({ message: reason.message }),
      ],
    ]);
  });
});
