import { z } from '@walkeros/core/dev';

const SASLSchema = z
  .object({
    mechanism: z
      .enum(['plain', 'scram-sha-256', 'scram-sha-512', 'aws', 'oauthbearer'])
      .describe(
        'SASL authentication mechanism. oauthbearer needs a token provider function, which these settings cannot hold, so it does not authenticate.',
      ),
    username: z
      .string()
      .optional()
      .describe('Username for plain/scram mechanisms.'),
    password: z
      .string()
      .optional()
      .describe('Password for plain/scram mechanisms.'),
    accessKeyId: z
      .string()
      .optional()
      .describe('AWS access key ID for the kafkajs mechanism aws.'),
    secretAccessKey: z
      .string()
      .optional()
      .describe('AWS secret access key for the kafkajs mechanism aws.'),
    sessionToken: z
      .string()
      .optional()
      .describe(
        'AWS session token for temporary credentials (mechanism: aws).',
      ),
    authorizationIdentity: z
      .string()
      .optional()
      .describe(
        'AWS authorization identity, required by kafkajs for mechanism aws.',
      ),
  })
  .strict();

const RetrySchema = z
  .object({
    maxRetryTime: z
      .number()
      .int()
      .positive()
      .optional()
      .describe('Max total retry wait in ms. Default: 30000.'),
    initialRetryTime: z
      .number()
      .int()
      .positive()
      .optional()
      .describe('First retry delay in ms. Default: 300.'),
    retries: z
      .number()
      .int()
      .min(0)
      .optional()
      .describe('Max retry count. Default: 5.'),
  })
  .strict();

export const KafkaSettingsSchema = z
  .object({
    brokers: z
      .array(z.string().min(1))
      .min(1)
      .describe('Kafka broker addresses (host:port). At least one required.'),
    clientId: z
      .string()
      .optional()
      .describe('Kafka client ID. Default: walkeros.'),
    ssl: z
      .union([z.boolean(), z.record(z.string(), z.unknown())])
      .optional()
      .describe(
        'TLS configuration. Set true for default TLS, or provide a tls.ConnectionOptions object for mTLS.',
      ),
    sasl: SASLSchema.optional().describe(
      'SASL authentication config (like mechanism plain for Confluent Cloud).',
    ),
    connectionTimeout: z
      .number()
      .int()
      .positive()
      .optional()
      .describe('Connection timeout in ms. Default: 1000.'),
    requestTimeout: z
      .number()
      .int()
      .positive()
      .optional()
      .describe(
        'Request timeout in ms. Default: a quarter of config.timeout (2500 at its 10 s default).',
      ),
    topic: z.string().min(1).describe('Target Kafka topic name.'),
    acks: z
      .number()
      .int()
      .min(-1)
      .max(1)
      .optional()
      .describe(
        'Acknowledgement level. -1 = all replicas, 1 = leader only, 0 = no answer from the broker, so a sent message counts delivered even if the broker did not write it (a WARN at init says so). Default: -1.',
      ),
    timeout: z
      .number()
      .int()
      .positive()
      .optional()
      .describe('Broker response timeout in ms. Default: 30000.'),
    compression: z
      .enum(['none', 'gzip', 'snappy', 'lz4', 'zstd'])
      .optional()
      .describe(
        'Message compression codec. Default: gzip. snappy, lz4 and zstd need a codec registered in kafkajs CompressionCodecs in the same process; without one every send fails.',
      ),
    idempotent: z
      .boolean()
      .optional()
      .describe(
        'Enable idempotent producer for exactly-once delivery. Default: false.',
      ),
    allowAutoTopicCreation: z
      .boolean()
      .optional()
      .describe('Allow auto-creation of topics on the broker. Default: false.'),
    key: z
      .string()
      .optional()
      .describe(
        'Mapping value path for message key derivation (e.g. user.id, data.userId). The value is text or a number, sent as its text; without a value the default is the key. Default: entity_action.',
      ),
    headers: z
      .record(z.string(), z.string())
      .optional()
      .describe('Static headers added to every message.'),
    retry: RetrySchema.optional().describe(
      'Retry configuration for transient failures. Default: 2 retries a tenth of config.timeout apart, so a send ends inside it. Set, it replaces that default, with the kafkajs defaults for any field left out.',
    ),
  })
  .strict();

export const SettingsSchema = z
  .object({
    kafka: KafkaSettingsSchema.describe(
      'Kafka connection and producer settings.',
    ),
  })
  .strict();

export type Settings = z.infer<typeof SettingsSchema>;
