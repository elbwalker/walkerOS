import type { FirehoseClientConfig } from '@aws-sdk/client-firehose';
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
  if (!mock?.FirehoseClient) throw new Error('mock env lacks FirehoseClient');
  const built: FirehoseClientConfig[] = [];
  class RecordingFirehoseClient extends mock.FirehoseClient {
    constructor(config: FirehoseClientConfig) {
      super(config);
      built.push(config);
    }
  }
  const { settings, config } = applyExample(examples.step.init);
  const example: PartialConfig = { ...config, settings: settings ?? {} };

  await destination.init(
    createMockContext({
      config: example,
      env: { AWS: { ...mock, FirehoseClient: RecordingFirehoseClient } },
      id: 'firehose',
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
