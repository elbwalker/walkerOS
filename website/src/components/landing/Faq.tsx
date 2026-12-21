import {
  FaqItem,
  Section,
  SectionHeading,
} from '@walkeros/explorer/design/components';
import { SECTION_ID } from './links';
import { sectionTags } from './tags';

export default function FaqSection() {
  return (
    <Section {...sectionTags('faq')} id={SECTION_ID.faq}>
      <SectionHeading eyebrow="FAQ" title="Questions we actually get." />
      <div>
        <FaqItem question="Can we keep using GTM?">
          Yes. GTM works as a destination and keeps firing your existing tags.
          Many teams start exactly like that.
        </FaqItem>
        <FaqItem question="Do we have to replace server-side GTM right away?">
          No. Run walkerOS next to sGTM, move one destination at a time, and
          switch off what you no longer need when you're ready.
        </FaqItem>
        <FaqItem question="Do I need a design system?">
          No. walkerOS works on any HTML, with your dataLayer or from your
          backend. A design system just makes tagging even faster.
        </FaqItem>
        <FaqItem question="Is it really free?">
          Yes. walkerOS is MIT-licensed and runs on your own infrastructure. The
          walkerOS app is optional, for teams.
        </FaqItem>
        <FaqItem question="Which frameworks and runtimes does it support?">
          Any frontend framework, since tagging is plain data attributes.
          Server-side it runs on Node, for example Express, AWS Lambda or GCP
          Functions.
        </FaqItem>
      </div>
    </Section>
  );
}
