import {
  CardGrid,
  ProblemCard,
  Section,
  SectionHeading,
} from '@walkeros/explorer/design/components';
import { SECTION_ID } from './links';
import { sectionTags } from './tags';

export default function WhySection() {
  return (
    <Section {...sectionTags('why')} id={SECTION_ID.why} tone="alt">
      <SectionHeading
        eyebrow="Why walkerOS"
        title="Your tag manager shouldn't be a black box."
      />
      <CardGrid min={280}>
        <ProblemCard
          number="01"
          title="Your data gets worse, and nothing warns you"
          answer="Config in git, validated and tested before it ships."
        >
          Meta events don't de-duplicate, GA4 traffic turns "Unassigned", events
          quietly stop arriving. You find out from your ad results.
        </ProblemCard>
        <ProblemCard
          number="02"
          title="Nobody can see what the server does"
          answer="Data flows anyone can read, as plain code."
        >
          A container your DPO can't inspect, a template language without npm,
          and no real way to keep the setup in git.
        </ProblemCard>
        <ProblemCard
          number="03"
          title="Setup takes days"
          answer="Your agent sets it up. You review the diff."
        >
          Cloud, DNS and a second container, before a single event is right.
        </ProblemCard>
        <ProblemCard
          number="04"
          title="Costs you can't fully control"
          answer="Your infrastructure, sized your way: serverless, containers or always-on."
        >
          Setup, logging and pricing are decided for you, by a cloud template or
          a hosting partner. Request counts rarely match your events.
        </ProblemCard>
      </CardGrid>
    </Section>
  );
}
