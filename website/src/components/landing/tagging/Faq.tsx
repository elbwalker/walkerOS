import {
  FaqItem,
  Section,
  SectionHeading,
} from '@walkeros/explorer/design/components';
import { sectionTags } from '../tags';

export default function FaqSection() {
  return (
    <Section {...sectionTags('faq')} tone="alt">
      <SectionHeading eyebrow="FAQ" title="Questions we actually get." />
      <div>
        <FaqItem question="Do I need a design system?">
          No. Tagging works on any HTML. A design system just multiplies the
          benefit, because one tagged component tracks every page that uses it.
        </FaqItem>
        <FaqItem question="We already have an in-house tracking layer. Why switch?">
          You don't have to throw it away. Keep your architecture and wrap the
          declarative walkerOS layer in your own API.
        </FaqItem>
        <FaqItem question="Can we keep using GTM?">
          Yes. GTM works as a destination and can keep firing your existing
          tags.
        </FaqItem>
        <FaqItem question="Does it work with our framework?">
          Yes. It's plain data attributes, so it works with React, Vue, Svelte,
          web components and server-rendered HTML.
        </FaqItem>
      </div>
    </Section>
  );
}
