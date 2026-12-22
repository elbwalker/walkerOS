import Link from '@docusaurus/Link';
import {
  ArticleTeaserTracking,
  Cluster,
  Section,
  SectionHeading,
  Split,
  Text,
  TextLink,
} from '@walkeros/explorer/design/components';
import { EXTERNAL, ROUTES } from '../links';
import { actionTags, sectionTags } from '../tags';

export default function ComponentSection() {
  return (
    <Section {...sectionTags('tagging')}>
      <Split
        start={
          <SectionHeading
            size="md"
            eyebrow="Tracking becomes part of your design system"
            title="Tag the component, not the page."
          />
        }
        end={
          <>
            <Text size="lg">
              <strong>The usual way:</strong> tracking calls are scattered
              across pages, and every new page needs its own.
            </Text>
            <Text size="lg">
              <strong>The walkerOS way:</strong> data attributes live in your
              component markup. Atoms, molecules, organisms and templates each
              add their part, and together they produce structured entity action
              events.
            </Text>
          </>
        }
      />
      <ArticleTeaserTracking />
      <Cluster gap="links">
        <TextLink
          {...actionTags('docs')}
          href={ROUTES.tagging}
          arrow
          linkComponent={Link}
        >
          Tagging docs
        </TextLink>
        <TextLink
          {...actionTags('mcp')}
          href={ROUTES.taggingMcp}
          tone="muted"
          arrow
          linkComponent={Link}
        >
          Tagging MCP
        </TextLink>
        <TextLink
          {...actionTags('demo')}
          href={EXTERNAL.storybook}
          tone="muted"
          arrow
          linkComponent={Link}
        >
          Watch the Storybook demo
        </TextLink>
      </Cluster>
    </Section>
  );
}
