import Layout from '@theme/Layout';
import AgentSection from '@site/src/components/landing/Agent';
import AppSection from '@site/src/components/landing/App';
import FaqSection from '@site/src/components/landing/Faq';
import FlowSection from '@site/src/components/landing/Flow';
import HeroSection from '@site/src/components/landing/Hero';
import MigrateSection from '@site/src/components/landing/Migrate';
import ProofSection from '@site/src/components/landing/Proof';
import ServerSection from '@site/src/components/landing/Server';
import ServicesSection from '@site/src/components/landing/Services';
import StartSection from '@site/src/components/landing/Start';
import WhySection from '@site/src/components/landing/Why';

export default function Home() {
  return (
    <Layout
      title="Open-source tag management your agents can build"
      description="Open-source, client- and server-side tag management as code. Collect events, enforce consent and route data to any tool, on your own infrastructure."
    >
      <main>
        <HeroSection />
        <WhySection />
        <FlowSection />
        <ServerSection />
        <AgentSection />
        <ProofSection />
        <MigrateSection />
        <StartSection />
        <FaqSection />
        <ServicesSection />
        <AppSection />
      </main>
    </Layout>
  );
}
