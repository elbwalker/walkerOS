import {
  CheckList,
  Section,
  SectionHeading,
  ServerPathViz,
  Split,
  Text,
} from '@walkeros/explorer/design/components';
import { SECTION_ID } from './links';
import { sectionTags } from './tags';

export default function ServerSection() {
  return (
    <Section {...sectionTags('server')} id={SECTION_ID.server} tone="alt">
      <Split
        start={
          <>
            <SectionHeading
              eyebrow="The server-side GTM alternative"
              title="Server-side tracking on your infrastructure."
              lead="Deploy the same pipeline to Express, AWS Lambda or GCP Functions. Pay only for your own cloud, with no hosting partner in between and full control over what leaves your servers."
            />
            <Text size="lg">
              <strong>True data ownership.</strong> Events are collected
              first-party, on your own domain, and land in your own cloud before
              any vendor sees them. The raw data is yours, not a copy you rent
              back from a tool.
            </Text>
            <CheckList
              layout="stack"
              items={[
                'First-party, on your own domain',
                'Self-hosted or in your own cloud',
                'One config for browser and server',
                'Versioned and reviewed in Git',
              ]}
            />
          </>
        }
        end={<ServerPathViz />}
      />
    </Section>
  );
}
