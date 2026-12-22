import {
  CardGrid,
  ProblemCard,
  Section,
  SectionHeading,
} from '@walkeros/explorer/design/components';
import { sectionTags } from '../tags';

export default function WhySection() {
  return (
    <Section {...sectionTags('why')} tone="alt">
      <SectionHeading
        eyebrow="Because event instrumentation is real engineering effort"
        title="Hand-written tracking doesn't scale."
      />
      <CardGrid min={280}>
        <ProblemCard number="01" title="Every feature needs a tracking ticket">
          Tracking comes after shipping. Missing events look like quiet days.
        </ProblemCard>
        <ProblemCard
          number="02"
          title="Your code speaks your vendor's language"
        >
          Every call site follows GA4's or Adobe's format. Switching tools means
          rewriting all of them, and your next contract negotiation starts weak.
        </ProblemCard>
        <ProblemCard number="03" title="Events without structure">
          Teams name the same click in different ways, so every report starts
          with cleanup.
        </ProblemCard>
      </CardGrid>
    </Section>
  );
}
