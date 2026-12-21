import Link from '@docusaurus/Link';
import {
  CardGrid,
  PlanCard,
  Section,
  SectionHeading,
} from '@walkeros/explorer/design/components';
import { EXTERNAL, ROUTES, SECTION_ID } from './links';
import { actionTags, cardTags, sectionTags } from './tags';

const PLANS = [
  {
    plan: 'open-source',
    title: 'Open source',
    text: 'Do it yourself, or with your agent',
    price: { amount: 'Free forever' },
    features: [
      'The full pipeline, client- and server-side',
      'MIT-licensed, self-hosted on your infrastructure',
      'Docs, agent skills and the walkerOS plugin',
      'Community support on GitHub',
    ],
    label: 'Get started',
    href: ROUTES.quickstart,
    highlight: true,
  },
  {
    plan: 'base',
    title: 'Base',
    text: '5 hours/month included',
    price: { amount: '€600', period: '/month' },
    features: [
      'Critical issues (P1): first response within 2 business days',
      'Other requests: first response within 3 business days',
      'Monthly check-in call',
      'Maintenance and bugfixes',
    ],
    label: 'Contact us',
    href: EXTERNAL.base,
  },
  {
    plan: 'premium',
    title: 'Premium',
    text: '10 hours/month included',
    price: { amount: '€1,200', period: '/month' },
    features: [
      'Critical issues (P1): first response within 1 business day',
      'Other requests: first response within 2 business days',
      'Check-in call every two weeks',
      'Maintenance, bugfixes and technical consulting',
    ],
    label: 'Contact us',
    href: EXTERNAL.premium,
  },
  {
    plan: 'enterprise',
    title: 'Enterprise',
    text: '20 hours/month included',
    price: { amount: '€2,400', period: '/month' },
    features: [
      'Critical issues (P1): first response within 4 hours',
      'Other requests: first response within 1 business day',
      'Weekly check-in call',
      'Maintenance, bugfixes and technical consulting',
      'Feature prioritization',
    ],
    label: 'Contact us',
    href: EXTERNAL.enterprise,
  },
];

export default function ServicesSection() {
  return (
    <Section {...sectionTags('plans')} id={SECTION_ID.plans} tone="alt">
      <SectionHeading
        eyebrow="Services"
        title="Keep walkerOS running smoothly"
        lead="walkerOS is free and open source. If you want a team behind it, add a monthly support package from elbwalker, the people who build walkerOS, with fixed response times and ongoing maintenance."
      />
      <CardGrid min={280}>
        {PLANS.map(
          ({ plan, title, text, price, features, label, href, highlight }) => (
            <PlanCard
              key={plan}
              {...cardTags('plan', 'plan', plan)}
              title={title}
              price={price}
              features={features}
              highlight={highlight}
              cta={{ label, href, attributes: actionTags('select') }}
              linkComponent={Link}
            >
              {text}
            </PlanCard>
          ),
        )}
      </CardGrid>
    </Section>
  );
}
