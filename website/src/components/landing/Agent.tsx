import {
  AgentRunViz,
  CardGrid,
  InlineCode,
  ProblemCard,
  Section,
  SectionHeading,
  Split,
  Text,
} from '@walkeros/explorer/design/components';
import { SECTION_ID } from './links';
import { sectionTags } from './tags';

export default function AgentSection() {
  return (
    <Section {...sectionTags('agent')} id={SECTION_ID.agent}>
      <Split
        start={
          <SectionHeading
            eyebrow="Because it's all code"
            title="Your agent sets it up. You review the diff."
            lead="walkerOS ships an MCP server, a CLI and agent skills. Your agent works on the same config you do, and its changes go through your usual dev workflow."
          />
        }
        end={
          <Text size="lg">
            <strong>Fully typed, end to end.</strong> TypeScript packages, a
            JSON schema for the flow config and{' '}
            <InlineCode>walkeros validate</InlineCode> give your agent
            autocomplete and clear errors, so a wrong mapping fails before it
            ships, not in your reports.
          </Text>
        }
      />
      <CardGrid min={280}>
        <ProblemCard number="01" title="Ask">
          “Set up walkerOS for GA4 and Meta CAPI, only with marketing consent.”
        </ProblemCard>
        <ProblemCard number="02" title="Review">
          Your agent writes the pipeline config. You review it like any pull
          request.
        </ProblemCard>
        <ProblemCard number="03" title="Simulate">
          Validate the config and push test events through the pipeline with the
          CLI before anything goes live.
        </ProblemCard>
        <ProblemCard number="04" title="Deploy">
          Browser bundle and server pipeline, built from the same config.
        </ProblemCard>
      </CardGrid>
      <AgentRunViz />
    </Section>
  );
}
