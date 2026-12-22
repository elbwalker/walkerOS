import {
  CardGrid,
  CaseCard,
  Section,
  SectionHeading,
} from '@walkeros/explorer/design/components';
import { sectionTags } from '../tags';

export default function ProofSection() {
  return (
    <Section {...sectionTags('proof')}>
      <SectionHeading
        eyebrow="In production"
        title="Tagged once. Still tracking."
      />
      <CardGrid min={440}>
        <CaseCard
          label="Media"
          title="About 50 components tagged once. Tracking ships with every new feature from day one."
        />
        <CaseCard
          label="Energy"
          title="Structured events replaced GTM workarounds. Zero cleanup workarounds left in GTM."
        />
      </CardGrid>
    </Section>
  );
}
