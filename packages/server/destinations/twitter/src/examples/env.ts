import type { SendDataValue, SendResponse } from '@walkeros/core';
import type { SendServerOptions } from '@walkeros/server-core';
import type { Env } from '../types';

/**
 * Example environment configurations for X (Twitter) Conversions API destination
 *
 * These environments provide standardized mock structures for testing
 * and development without requiring actual HTTP requests.
 */

type SendServerFn = (
  url: string,
  data?: SendDataValue,
  options?: SendServerOptions,
) => Promise<SendResponse>;

/**
 * Mock sendServer function that answers as X does for a processed conversion
 */
const mockSendServer: SendServerFn = async () => {
  return {
    data: {
      request: { params: { account_id: '18ce552mlaq' } },
      data: {
        conversions_processed: 1,
        debug_id: 'ff02e052-36e4-47d6-bdf0-6d8986446562',
      },
    },
  };
};

/**
 * Standard mock environment for push operations
 *
 * Use this for testing X Conversions API events without making
 * actual HTTP requests to X's servers. The pinned OAuth nonce and time make
 * the signed Authorization header the same on every run.
 */
export const push: Env = {
  sendServer: mockSendServer,
  oauth: {
    getNonce: () => 'n0nc3',
    getTimeStamp: () => 1700000900,
  },
};

export const simulation = ['sendServer'];
