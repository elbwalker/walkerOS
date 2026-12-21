import {
  CardGrid,
  CaseCard,
  Section,
  SectionHeading,
} from '@walkeros/explorer/design/components';
import { SECTION_ID } from './links';
import { sectionTags } from './tags';

export default function ProofSection() {
  return (
    <Section {...sectionTags('proof')} id={SECTION_ID.proof} tone="alt">
      <SectionHeading
        eyebrow="In production"
        title="Teams that own their tracking."
        lead="Run walkerOS next to GTM, replace client- or server-side, or replace both. Every setup works on its own."
      />
      <CardGrid min={300}>
        <CaseCard
          title="Media tech unit"
          tags={[
            { label: 'Client-side' },
            { label: 'GTM replaced', highlight: true },
          ]}
        >
          The technology arm of a large media organization, building the digital
          products for several media brands. walkerOS replaced GTM in the
          browser and handles billions of events. Around 50 components tagged
          once, with data captured independently of any analytics vendor.
          Switching vendors is now a config change, not a rebuild.
        </CaseCard>
        <CaseCard
          title="Multi-brand energy group"
          tags={[
            { label: 'Client- and server-side' },
            { label: 'Next to sGTM', highlight: true },
          ]}
        >
          A leading regional energy provider in Germany, part of a European
          energy group, with separate electricity and gas brands and over a
          million customers. walkerOS runs client- and server-side next to GTM
          and sGTM across their brands, so they compare both setups on live
          data. Structured events already replaced the workarounds that had
          piled up in GTM.
        </CaseCard>
        <CaseCard
          label="CASAMODA · VENTI"
          title="Menswear brands, Oldenburg"
          tags={[
            { label: 'Client- and server-side' },
            { label: 'GTM & sGTM replaced', highlight: true },
          ]}
        >
          The menswear company behind CASAMODA and VENTI replaced client- and
          server-side GTM in their online shops with walkerOS, self-hosted on
          their own AWS. Run by a one-person data team. One pipeline sends every
          event to Snowflake, GA4, Meta and Google Ads, paying only for their
          own cloud, with no hosting partner in between.
        </CaseCard>
      </CardGrid>
    </Section>
  );
}
