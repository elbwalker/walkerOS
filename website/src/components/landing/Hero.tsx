import Link from '@docusaurus/Link';
import {
  AgentEventViz,
  CheckList,
  CopyButton,
  Hero,
  InstallCommand,
  TextLink,
} from '@walkeros/explorer/design/components';
import { ROUTES } from './links';
import { actionTags, sectionTags } from './tags';

const SETUP_PROMPT =
  'Set up walkerOS (https://www.walkeros.io) for this project. First install the walkerOS plugin for Claude Code (/plugin marketplace add elbwalker/walkerOS, then /plugin install walkeros@elbwalker). In another MCP client, add the local server instead: npx @walkeros/mcp. Then ask me which tools I send data to (for example GA4, Meta or BigQuery), which consent each one needs, and whether tracking should run in the browser, on a server, or both. Create a flow.json with the browser source (data-elb tagging) and those destinations, with a consent rule per destination. Run walkeros validate, simulate a test event with walkeros push --simulate for each destination, and show me the result before anything goes live.';

export default function HeroSection() {
  return (
    <Hero
      {...sectionTags('hero')}
      eyebrow="Client- and server-side tag management"
      title="Open-source tag management"
      highlight="your agents can build."
      lead="walkerOS replaces your tag manager with code you own. Collect events, enforce consent and route data to any tool, on your own infrastructure. Because it's all code, your agent can set it up."
      actions={
        <>
          <CopyButton
            {...actionTags('prompt')}
            text={SETUP_PROMPT}
            done="Copied. Paste it into your agent"
            hint="Copies this prompt"
          >
            Copy setup prompt
          </CopyButton>
          <InstallCommand
            {...actionTags('copy')}
            command="/plugin marketplace add elbwalker/walkerOS"
            prompt=">"
          />
          <InstallCommand
            {...actionTags('copy')}
            command="/plugin install walkeros@elbwalker"
            prompt=">"
          />
        </>
      }
      proof={
        <>
          <TextLink
            {...actionTags('quickstart')}
            href={ROUTES.quickstart}
            arrow
            linkComponent={Link}
          >
            Or follow the quickstart manually
          </TextLink>
          <CheckList
            align="center"
            items={[
              'MIT-licensed',
              'Client- and server-side',
              'First-party, on your infrastructure',
              'Fully typed',
            ]}
          />
        </>
      }
    >
      <AgentEventViz />
    </Hero>
  );
}
