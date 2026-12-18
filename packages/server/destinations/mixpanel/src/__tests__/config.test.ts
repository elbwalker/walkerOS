import { getConfig } from '../config';
import { SettingsSchema } from '../schemas';
import type { Env, MixpanelClient } from '../types';
import { createMockLogger } from '@walkeros/core';

const mockClient: MixpanelClient = {
  track: jest.fn(),
  import: jest.fn(),
  alias: jest.fn(),
  people: {
    set: jest.fn(),
    set_once: jest.fn(),
    increment: jest.fn(),
    append: jest.fn(),
    union: jest.fn(),
    remove: jest.fn(),
    unset: jest.fn(),
    delete_user: jest.fn(),
  },
  groups: {
    set: jest.fn(),
    set_once: jest.fn(),
    union: jest.fn(),
    remove: jest.fn(),
    unset: jest.fn(),
    delete_group: jest.fn(),
  },
};

const mockEnv: Env = {
  Mixpanel: {
    init: jest.fn().mockReturnValue(mockClient) as (
      ...args: unknown[]
    ) => MixpanelClient,
  },
};

describe('getConfig', () => {
  const logger = createMockLogger();

  it('should throw when apiKey is missing', () => {
    expect(() => getConfig({}, mockEnv, logger)).toThrow();
  });

  it('asks Mixpanel for its verbose answer by default', () => {
    const config = getConfig(
      { settings: { apiKey: 'test-token' } },
      mockEnv,
      logger,
    );
    expect(config.settings.client).toBe(mockClient);
    expect(config.settings.apiKey).toBe('test-token');
    expect(mockEnv.Mixpanel!.init).toHaveBeenCalledWith('test-token', {
      verbose: true,
    });
  });

  it('should pass SDK options to init', () => {
    (mockEnv.Mixpanel!.init as jest.Mock).mockClear();
    getConfig(
      {
        settings: {
          apiKey: 'test-token',
          host: 'api-eu.mixpanel.com',
          secret: 'my-secret',
          debug: true,
        },
      },
      mockEnv,
      logger,
    );
    expect(mockEnv.Mixpanel!.init).toHaveBeenCalledWith('test-token', {
      host: 'api-eu.mixpanel.com',
      secret: 'my-secret',
      debug: true,
      verbose: true,
    });
  });

  it('should warn when useImport is true without secret', () => {
    const warnSpy = jest.spyOn(logger, 'warn');
    getConfig(
      {
        settings: {
          apiKey: 'test-token',
          useImport: true,
        },
      },
      mockEnv,
      logger,
    );
    expect(warnSpy).toHaveBeenCalledWith(
      'Mixpanel useImport needs settings.secret for /import: the project token or the Project Secret',
    );
    warnSpy.mockRestore();
  });
});

describe('settings schema', () => {
  it.each<[string, Record<string, unknown>, boolean]>([
    [
      'takes group',
      {
        group: { map: { key: { value: 'company_id' }, id: 'data.company_id' } },
      },
      true,
    ],
    ['refuses include', { include: ['data'] }, false],
  ])('%s', (_name, settings, success) => {
    expect(
      SettingsSchema.safeParse({ apiKey: 'token', ...settings }).success,
    ).toBe(success);
  });
});

describe('destroy', () => {
  it('should clear client reference', () => {
    const dest = require('../').default;
    const logger = createMockLogger();
    const config = getConfig(
      { settings: { apiKey: 'test-token' } },
      mockEnv,
      logger,
    );
    expect(config.settings.client).toBeDefined();

    dest.destroy?.({ config, logger, id: 'test', env: mockEnv });
    expect(config.settings.client).toBeUndefined();
  });
});
