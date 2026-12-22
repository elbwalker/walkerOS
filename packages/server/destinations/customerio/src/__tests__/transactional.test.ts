import { createEvent } from '@walkeros/core';
import { APIClient } from 'customerio-node';
import type { Mapping } from '../types';
import { flowWith, recording } from './support';

const message = {
  to: 'user.email',
  transactional_message_id: { value: '2' },
  identifiers: { map: { id: 'user.id' } },
};

/** One order through a silent rule, on the SDK's client with no network. */
async function send(settings: Mapping, withClient = true) {
  const { calls, trackClient } = recording();
  const apiClient = new APIClient('app-key');
  const post = jest.spyOn(apiClient.request, 'post').mockResolvedValue({});
  const { push } = await flowWith(
    { mapping: { order: { complete: { silent: true, settings } } } },
    withClient ? { trackClient, apiClient } : { trackClient },
  );
  const reason = await push(
    createEvent({
      name: 'order complete',
      user: { id: 'us3r', email: 'a@example.com' },
    }),
  );
  return { calls, post, reason };
}

describe('customerio transactional calls', () => {
  it.each([
    ['sendEmail', 'https://api.customer.io/v1/send/email'],
    ['sendPush', 'https://api.customer.io/v1/send/push'],
  ])('%s goes through the real APIClient', async (call, url) => {
    const { post, reason } = await send({ [call]: { map: message } });

    expect(reason).toBeUndefined();
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith(
      url,
      expect.objectContaining({
        to: 'a@example.com',
        transactional_message_id: '2',
        identifiers: { id: 'us3r' },
      }),
    );
  });

  it('sends an email with its own content instead of a template', async () => {
    const { transactional_message_id: _id, ...rest } = message;
    const content = {
      subject: { value: 'Your order' },
      body: { value: 'Thank you' },
      from: { value: 'shop@example.com' },
    };
    const { post, reason } = await send({
      sendEmail: { map: { ...rest, ...content } },
    });

    expect(reason).toBeUndefined();
    expect(post).toHaveBeenCalledWith(
      'https://api.customer.io/v1/send/email',
      expect.objectContaining({ subject: 'Your order', body: 'Thank you' }),
    );
  });

  const without = (field: string) =>
    Object.fromEntries(
      Object.entries(message).filter(([key]) => key !== field),
    );

  it.each<[string, Mapping, boolean, string, string]>([
    [
      'sendEmail',
      { sendEmail: { map: message } },
      false,
      'config',
      'settings.appApiKey',
    ],
    [
      'sendPush',
      { sendPush: { map: message } },
      false,
      'config',
      'settings.appApiKey',
    ],
    [
      'sendEmail',
      { sendEmail: { map: without('to') } },
      true,
      'missing-input',
      'to',
    ],
    [
      'sendEmail',
      { sendEmail: { map: without('transactional_message_id') } },
      true,
      'missing-input',
      'transactional_message_id',
    ],
    [
      'sendPush',
      { sendPush: { map: { ...message, identifiers: 'user.id' } } },
      true,
      'missing-input',
      'identifiers',
    ],
  ])('fails a %s rule %#', async (call, settings, withClient, code, field) => {
    const { post, reason } = await send(settings, withClient);

    expect(reason).toMatchObject({
      code,
      message: `Customer.io ${call}: ${field} missing`,
      retryable: false,
    });
    expect(post).not.toHaveBeenCalled();
  });
});
