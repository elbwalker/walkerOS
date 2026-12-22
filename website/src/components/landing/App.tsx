import Link from '@docusaurus/Link';
import {
  Button,
  Card,
  Cluster,
  FeatureItem,
  Section,
  SectionHeading,
  Split,
  TextLink,
} from '@walkeros/explorer/design/components';
import { EXTERNAL, SECTION_ID } from './links';
import { actionTags, sectionTags } from './tags';

export default function AppSection() {
  return (
    <Section {...sectionTags('app')} id={SECTION_ID.app}>
      <Card padding="lg" radius="xl" glow>
        <Split
          start={
            <>
              <SectionHeading
                eyebrow="walkerOS app"
                title="Need more?"
                lead="The walkerOS app builds on the same open-source pipeline and adds what teams need on top. Your config stays yours, with or without the app."
              />
              <Cluster gap="links">
                <Button
                  {...actionTags('app')}
                  href={EXTERNAL.app}
                  linkComponent={Link}
                >
                  Check out the walkerOS app
                </Button>
                <TextLink
                  {...actionTags('demo')}
                  href={EXTERNAL.talk}
                  arrow
                  linkComponent={Link}
                >
                  Book a demo
                </TextLink>
              </Cluster>
            </>
          }
          end={
            <>
              <FeatureItem title="Collaboration">
                Plan, review and ship tracking together, across data, marketing
                and dev.
              </FeatureItem>
              <FeatureItem title="Governance">
                Know what every change does, who made it and what it sends
                where, whether a person or an agent made it.
              </FeatureItem>
              <FeatureItem title="Managed in the EU (optional)">
                We run the pipeline for you on EU infrastructure, if you'd
                rather not host it yourself.
              </FeatureItem>
            </>
          }
        />
      </Card>
    </Section>
  );
}
