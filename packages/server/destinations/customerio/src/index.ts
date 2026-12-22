import type {
  Destination,
  Settings,
  CustomerIoTrackClientMock,
  CustomerIoApiClientMock,
} from './types';
import { StepError } from '@walkeros/core';
import { APIClient, RegionEU, RegionUS, TrackClient } from 'customerio-node';
import { getConfig } from './config';
import { push } from './push';

// Types
export * as DestinationCustomerIo from './types';

export const destinationCustomerIo: Destination = {
  type: 'customerio',

  config: {},

  init({ config: partialConfig, env }) {
    const config = getConfig(partialConfig);
    const settings = config.settings!;

    // Use env mocks if provided (testing), otherwise create real SDK clients
    const envTyped = env as
      | {
          trackClient?: CustomerIoTrackClientMock;
          apiClient?: CustomerIoApiClientMock;
        }
      | undefined;

    if (!envTyped?.trackClient) {
      // Production path: create real TrackClient
      try {
        const region = settings.region === 'eu' ? RegionEU : RegionUS;
        settings._trackClient = new TrackClient(
          settings.siteId,
          settings.apiKey,
          {
            region,
            ...(settings.timeout ? { timeout: settings.timeout } : {}),
          },
        );
      } catch (err) {
        throw new StepError('Failed to initialize Customer.io TrackClient', {
          code: 'config',
          cause: err,
        });
      }
    }

    if (!envTyped?.apiClient && settings.appApiKey) {
      // Production path: create real APIClient for transactional messaging
      try {
        const region = settings.region === 'eu' ? RegionEU : RegionUS;
        settings._apiClient = new APIClient(settings.appApiKey, {
          region,
          ...(settings.timeout ? { timeout: settings.timeout } : {}),
        });
      } catch (err) {
        throw new StepError('Failed to initialize Customer.io APIClient', {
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

  async destroy({ config }) {
    const settings = config?.settings;
    // TrackClient has no flush -- just clear references
    if (settings) {
      settings._trackClient = undefined;
      settings._apiClient = undefined;
    }
  },
};

export default destinationCustomerIo;
