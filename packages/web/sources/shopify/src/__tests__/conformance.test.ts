import path from 'path';
import { conformance } from '@walkeros/collector/dev';
import { sourceShopify } from '../index';
import { examples, schemas } from '../dev';
import { closeShops } from './flow';

afterEach(closeShops);

it('conforms', async () => {
  jest.useRealTimers();
  // Without the snippet's queue the source reports an ERROR on purpose.
  examples.installPixel();
  await conformance('source', sourceShopify, {
    profile: 'source',
    examples: examples.step,
    schema: schemas.settings,
    settings: {},
    root: path.join(__dirname, '..', '..'),
    createTrigger: examples.createTrigger,
  });
});
