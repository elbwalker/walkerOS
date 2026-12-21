import Layout from '@theme/Layout';
import ComponentSection from '@site/src/components/landing/tagging/Component';
import FaqSection from '@site/src/components/landing/tagging/Faq';
import FeaturesSection from '@site/src/components/landing/tagging/Features';
import HeroSection from '@site/src/components/landing/tagging/Hero';
import ProofSection from '@site/src/components/landing/tagging/Proof';
import QuickstartSection from '@site/src/components/landing/tagging/Quickstart';
import VendorSection from '@site/src/components/landing/tagging/Vendor';
import WhySection from '@site/src/components/landing/tagging/Why';

export default function Tagging() {
  return (
    <Layout
      title="Design system tagging"
      description="User behavior tracking that ships with your components. Tag a component once, and every page that uses it is tracked."
    >
      <main>
        <HeroSection />
        <WhySection />
        <ComponentSection />
        <VendorSection />
        <ProofSection />
        <FeaturesSection />
        <QuickstartSection />
        <FaqSection />
      </main>
    </Layout>
  );
}
