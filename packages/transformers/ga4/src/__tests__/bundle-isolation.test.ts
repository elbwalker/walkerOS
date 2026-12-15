import * as path from 'node:path';
import type { BuildOptions, Plugin } from 'esbuild';
import { build } from 'esbuild';
import { minify } from 'terser';

// __tests__ -> src -> ga4 -> transformers -> packages -> root
const nodeModules = path.resolve(__dirname, '../../../../../node_modules');
const entry = path.resolve(__dirname, '../index.ts');

const options: BuildOptions = {
  bundle: true,
  treeShaking: true,
  platform: 'neutral',
  format: 'esm',
  write: false,
  external: ['@walkeros/*'],
  nodePaths: [nodeModules],
  logLevel: 'silent',
};

/** What a destination bundles when it imports `names` from this package. */
async function bundleImport(names: string): Promise<string> {
  // The dist ships as one terser-minified file (tsup), so `sideEffects: false`
  // cannot drop a part of it: build that file first, then import from it.
  const single = await build({ ...options, entryPoints: [entry] });
  const minified = await minify(single.outputFiles?.[0]?.text ?? '', {
    module: true,
  });
  const pkg = minified.code ?? '';
  const asPackage: Plugin = {
    name: 'single-file-package',
    setup(builder) {
      builder.onResolve({ filter: /^ga4$/ }, () => ({
        path: 'ga4',
        namespace: 'single-file-package',
      }));
      builder.onLoad(
        { filter: /.*/, namespace: 'single-file-package' },
        () => ({
          contents: pkg,
          loader: 'js',
        }),
      );
    },
  };
  const result = await build({
    ...options,
    stdin: { contents: `export { ${names} } from 'ga4';`, loader: 'js' },
    plugins: [asPackage],
  });
  return result.outputFiles?.[0]?.text ?? '';
}

// `checkout shipping` is a name only the decoder's default mapping holds.
describe('bundle isolation', () => {
  it('leaves the decoder out of a bundle that imports only the Google helpers', async () => {
    const bundle = await bundleImport(
      'normalizeEventName, resolveConsentMode, consentModeParameters, DEFAULT_CONSENT_MODE_MAPPING, toGoogleClientId, toGoogleSessionId',
    );
    expect(bundle).not.toContain('checkout shipping');
  });

  it('keeps the decoder in a bundle that imports it', async () => {
    expect(await bundleImport('transformerGa4')).toContain('checkout shipping');
  });
});
