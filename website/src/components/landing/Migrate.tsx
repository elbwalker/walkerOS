import Link from '@docusaurus/Link';
import {
  InlineCode,
  Section,
  SectionHeading,
  StepList,
  Text,
  TextLink,
} from '@walkeros/explorer/design/components';
import { useWalkerosVersion } from '../snippets/useWalkerosVersion';
import { walkerjsUrl } from '../snippets/walkerjs-url';
import { EXTERNAL, ROUTES, SECTION_ID } from './links';
import { actionTags, sectionTags } from './tags';

export default function MigrateSection() {
  const version = useWalkerosVersion();
  return (
    <Section {...sectionTags('migrate')} id={SECTION_ID.migrate}>
      <SectionHeading
        eyebrow="Because nobody does a big-bang migration"
        title="Switch at your own pace."
        lead="Start small and keep what works. Every step stands on its own, and you can stop at any of them."
      />
      <StepList
        steps={[
          {
            title: 'Keep GTM, enhance the dataLayer',
            content: (
              <>
                <p>
                  walker.js replaces gtag and manual pushes. GTM stays as a
                  destination and keeps firing your tags.
                </p>
                <InlineCode>
                  {`<script async src="${walkerjsUrl(version)}"></script>`}
                </InlineCode>
                <TextLink
                  {...actionTags('script')}
                  href={ROUTES.walkerjs}
                  arrow
                  linkComponent={Link}
                >
                  Start with one script tag
                </TextLink>
              </>
            ),
          },
          {
            title: 'Move destinations one by one',
            content: (
              <p>
                Send{' '}
                <TextLink
                  {...actionTags('docs')}
                  href={ROUTES.ga4}
                  linkComponent={Link}
                >
                  GA4
                </TextLink>{' '}
                or{' '}
                <TextLink
                  {...actionTags('docs')}
                  href={ROUTES.metaPixel}
                  linkComponent={Link}
                >
                  Meta
                </TextLink>{' '}
                directly from walkerOS in the browser. Run both in parallel and
                compare.
              </p>
            ),
          },
          {
            title: 'Run next to sGTM',
            content: (
              <p>
                Route one destination server-side through walkerOS while sGTM
                keeps running.
              </p>
            ),
          },
          {
            title: "Switch off when you're ready",
            content: (
              <p>
                Turn off what you no longer need. Or keep GTM as a destination
                for good.
              </p>
            ),
          },
        ]}
      />
      <Text size="lg">
        Want help with the switch, or don't know where to start?{' '}
        <TextLink
          {...actionTags('talk')}
          href={EXTERNAL.talk}
          arrow
          linkComponent={Link}
        >
          Talk to us
        </TextLink>
      </Text>
    </Section>
  );
}
