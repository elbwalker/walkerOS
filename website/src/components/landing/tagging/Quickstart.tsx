import Link from '@docusaurus/Link';
import {
  InlineCode,
  QuickstartSteps,
  Section,
  SectionHeading,
  TextLink,
} from '@walkeros/explorer/design/components';
import { ROUTES } from '../links';
import { actionTags, sectionTags } from '../tags';

const STEPS = [
  {
    title: 'Install walker.js',
    text: <InlineCode>npm i @walkeros/walker.js</InlineCode>,
  },
  {
    title: 'Tag your components',
    text: (
      <InlineCode>
        {'<div data-elb="product" data-elbaction="visible:impression">'}
      </InlineCode>
    ),
  },
  {
    title: 'Get structured events',
    text: (
      <InlineCode>{'{ event: "product impression", data: { … } }'}</InlineCode>
    ),
  },
];

export default function QuickstartSection() {
  return (
    <Section {...sectionTags('quickstart')}>
      <SectionHeading
        eyebrow="Quickstart"
        title="From install to structured events in three steps."
      />
      <QuickstartSteps steps={STEPS}>
        <TextLink
          {...actionTags('guide')}
          href={ROUTES.walkerjs}
          arrow
          linkComponent={Link}
        >
          Read the full quickstart guide
        </TextLink>
      </QuickstartSteps>
    </Section>
  );
}
