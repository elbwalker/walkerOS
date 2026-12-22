import Link from '@docusaurus/Link';
import {
  Button,
  CheckList,
  Hero,
  HeroTaggingViz,
  InstallCommand,
} from '@walkeros/explorer/design/components';
import { ROUTES } from '../links';
import { actionTags, sectionTags } from '../tags';

export default function HeroSection() {
  return (
    <Hero
      {...sectionTags('hero')}
      eyebrow="Design system tagging"
      title="User behavior tracking that ships with"
      highlight="your components."
      lead="Tag a component once, and every page that uses it is tracked. Switching analytics tools becomes a config change."
      actions={
        <>
          <Button
            {...actionTags('quickstart')}
            href={ROUTES.walkerjs}
            linkComponent={Link}
          >
            Quickstart
          </Button>
          <InstallCommand
            {...actionTags('copy')}
            command="npm i @walkeros/walker.js"
          />
        </>
      }
      proof={
        <CheckList
          align="center"
          items={[
            'MIT-licensed',
            'Works with any framework',
            'Storybook addon',
          ]}
        />
      }
    >
      <HeroTaggingViz />
    </Hero>
  );
}
