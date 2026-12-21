import Link from '@docusaurus/Link';
import {
  CardGrid,
  FeatureItem,
  Section,
  SectionHeading,
  Split,
} from '@walkeros/explorer/design/components';
import { ROUTES } from '../links';
import { actionTags, cardTags, sectionTags } from '../tags';

const FEATURES = [
  {
    topic: 'consent',
    title: 'Consent before data moves',
    href: ROUTES.consent,
    text: "Set the consent each destination needs. Until a visitor grants it, that destination's events wait in a queue and nothing is sent to it.",
  },
  {
    topic: 'storybook',
    title: 'Storybook addon',
    href: ROUTES.storybook,
    text: "See every component's events while you build it.",
  },
  {
    topic: 'session',
    title: 'Session detection',
    href: ROUTES.session,
    text: 'Sessions and new visits, without extra setup.',
  },
  {
    topic: 'datalayer',
    title: 'dataLayer migration',
    href: ROUTES.dataLayer,
    text: 'Run next to your existing dataLayer and move over step by step.',
  },
  {
    topic: 'flow',
    title: 'Version-controlled tracking',
    href: ROUTES.flow,
    text: 'Your tracking config lives in your repo and goes through review.',
  },
];

export default function FeaturesSection() {
  return (
    <Section {...sectionTags('features')} tone="alt">
      <Split
        variant="aside"
        start={
          <SectionHeading
            eyebrow="More features"
            title="Everything around the event, built in."
          />
        }
        end={
          <CardGrid min={300} gap="features">
            {FEATURES.map((feature) => (
              <FeatureItem
                key={feature.topic}
                {...cardTags('feature', 'topic', feature.topic)}
                title={feature.title}
                href={feature.href}
                linkComponent={Link}
                linkAttributes={actionTags('docs')}
              >
                {feature.text}
              </FeatureItem>
            ))}
          </CardGrid>
        }
      />
    </Section>
  );
}
