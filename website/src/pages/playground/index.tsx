import { JSX } from 'react';
import Layout from '@theme/Layout';
import { Playground } from '@walkeros/explorer';

export default function PlaygroundPage(): JSX.Element {
  return (
    <Layout title="Playground" description="Interactive walkerOS playground">
      <main>
        <Playground
          eyebrow="Playground"
          title="From markup to vendor, live."
          lead="Change the component, its data or the mapping, and watch every view and click turn into a GA4 event."
        />
      </main>
    </Layout>
  );
}
