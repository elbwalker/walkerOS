import {
  FlowBuilder,
  Section,
  SectionHeading,
} from '@walkeros/explorer/design/components';
import { SECTION_ID } from './links';
import { sectionTags } from './tags';

export default function FlowSection() {
  return (
    <Section {...sectionTags('flow')} id={SECTION_ID.flow}>
      <SectionHeading
        eyebrow="One pipeline, as code"
        title="Collect. Process. Deliver."
        lead="walkerOS is one pipeline from the first click to every tool you use. Each part is a small, readable piece of config. Pick yours and see the file it becomes."
      />
      <FlowBuilder />
    </Section>
  );
}
