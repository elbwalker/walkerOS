import Link from '@docusaurus/Link';
import {
  CardGrid,
  ProblemCard,
  Section,
  SectionHeading,
  TextLink,
} from '@walkeros/explorer/design/components';
import { ROUTES, SECTION_ID } from './links';
import { actionTags, cardTags, sectionTags } from './tags';

const TOPICS = [
  {
    topic: 'tagging',
    title: 'Design system tagging',
    text: 'Tag a component once, and every page that uses it is tracked.',
    label: 'Learn more',
    href: ROUTES.taggingPage,
  },
  {
    topic: 'server',
    title: 'Server-side',
    text: 'Run the pipeline on Express, AWS Lambda or GCP Functions.',
    label: 'Docs',
    href: ROUTES.docs,
  },
  {
    topic: 'agents',
    title: 'Agents, MCP and CLI',
    text: 'Set up, test and deploy walkerOS from your agent or terminal.',
    label: 'Skills',
    href: ROUTES.skills,
  },
];

export default function StartSection() {
  return (
    <Section {...sectionTags('start')} id={SECTION_ID.start} tone="alt">
      <SectionHeading eyebrow="Go deeper" title="Pick your starting point." />
      <CardGrid min={280}>
        {TOPICS.map(({ topic, title, text, label, href }) => (
          <ProblemCard
            key={topic}
            {...cardTags('topic', 'topic', topic)}
            title={title}
          >
            {text}{' '}
            <TextLink
              {...actionTags('open')}
              href={href}
              arrow
              linkComponent={Link}
            >
              {label}
            </TextLink>
          </ProblemCard>
        ))}
      </CardGrid>
    </Section>
  );
}
