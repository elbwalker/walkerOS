import type {
  Destination,
  Settings,
  KlaviyoEventsApiMock,
  KlaviyoProfilesApiMock,
} from './types';
import { StepError } from '@walkeros/core';
import { retryBudget } from '@walkeros/server-core';
import { getConfig } from './config';
import { push } from './push';

// Types
export * as DestinationKlaviyo from './types';

export const destinationKlaviyo: Destination = {
  type: 'klaviyo',

  config: {},

  init({ config: partialConfig, env }) {
    const config = getConfig(partialConfig);
    const settings = config.settings!;

    // Use env mocks if provided (testing), otherwise create real SDK instances
    const envTyped = env as
      | {
          eventsApi?: KlaviyoEventsApiMock;
          profilesApi?: KlaviyoProfilesApiMock;
        }
      | undefined;

    if (!envTyped?.eventsApi || !envTyped?.profilesApi) {
      // Production path: create real API instances
      try {
        // Use dynamic require to avoid bundling the SDK when not needed
        // and to allow tests to mock via jest.mock('klaviyo-api').
        const klaviyoApi = require('klaviyo-api');
        const {
          ApiKeySession,
          EventsApi,
          ProfilesApi,
          RetryWithExponentialBackoff,
        } = klaviyoApi;
        // The SDK's wait before a retry is capped near a tenth of
        // config.timeout (maxInterval, in seconds, plus up to half of it at
        // random), and numRetries counts attempts, so 2 is one retry. The SDK
        // has no request timeout and waits out a Retry-After.
        const { retries, wait } = retryBudget(partialConfig.timeout);
        const session = new ApiKeySession(
          settings.apiKey,
          new RetryWithExponentialBackoff({
            numRetries: retries,
            maxInterval: wait / 1000,
          }),
        );
        settings._eventsApi = new EventsApi(session) as KlaviyoEventsApiMock;
        settings._profilesApi = new ProfilesApi(
          session,
        ) as KlaviyoProfilesApiMock;
      } catch (err) {
        throw new StepError('Failed to initialize Klaviyo SDK', {
          code: 'config',
          cause: err,
        });
      }
    }

    settings._state = {};

    return config;
  },

  async push(event, context) {
    return await push(event, context);
  },
};

export default destinationKlaviyo;
