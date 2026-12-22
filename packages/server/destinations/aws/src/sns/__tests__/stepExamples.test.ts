import type { SNSClientConfig } from '@aws-sdk/client-sns';
import { createMockContext } from '@walkeros/core';
import { applyExample } from '@walkeros/core/dev';
import destination from '../';
import * as examples from '../examples';
import type { PartialConfig } from '../types';

// Every example's out runs in the conformance test (the kit's item 1). The
// client's options carry the credentials, so no simulation records them: here
// they are read off the constructor.
it("builds the init example's client with its region, keys and timeout", async () => {
  const mock = examples.env.push.AWS;
  if (!mock?.SNSClient) throw new Error('mock env lacks SNSClient');
  const built: SNSClientConfig[] = [];
  class RecordingSNSClient extends mock.SNSClient {
    constructor(config: SNSClientConfig) {
      super(config);
      built.push(config);
    }
  }
  const { settings, config } = applyExample(examples.step.init);
  const example: PartialConfig = { ...config, settings: settings ?? {} };

  await destination.init(
    createMockContext({
      config: example,
      env: { AWS: { ...mock, SNSClient: RecordingSNSClient } },
      id: 'sns',
    }),
  );

  expect(built).toEqual([
    {
      region: 'eu-central-1',
      credentials: {
        accessKeyId: '$secret.AWS_ACCESS_KEY_ID',
        secretAccessKey: '$secret.AWS_SECRET_ACCESS_KEY',
      },
      requestHandler: { requestTimeout: 2500, throwOnRequestTimeout: true },
    },
  ]);
});
