import path from 'path';
import { conformance } from '@walkeros/collector/dev';
import { transformerShopify } from '../transformer';
import { examples, schemas } from '../dev';

// The kit pushes an event. The other examples hold a request and run on a
// real flow in stepExamples.test.ts.
const { notWired } = examples.step;

it('conforms', async () => {
  await conformance('transformer', transformerShopify, {
    profile: 'transformer',
    examples: { notWired },
    schema: schemas.settings,
    settings: { secret: 'test-secret' },
    root: path.join(__dirname, '..', '..'),
  });
});
