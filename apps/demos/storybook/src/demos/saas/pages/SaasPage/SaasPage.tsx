import { useState, type ReactElement } from 'react';
import { ViewSource } from '@walkeros/explorer';
import { Link } from '../../../../shared/atoms/Link';
import type { DemoPageProps } from '../../../../shared/controls';
import { LanguageProvider, useText } from '../../../../shared/language';
import { Footer } from '../../../../shared/organisms/Footer';
import { Header, HeaderControls } from '../../../../shared/organisms/Header';
import { PromotionBanner } from '../../../../shared/organisms/PromotionBanner';
import { userAttribute } from '../../../../shared/personas';
import { OnePager, VirtualPage } from '../../../../shared/templates/OnePager';
import { Billing } from '../../organisms/Billing';
import { PricingTable } from '../../organisms/PricingTable';
import { TemplateGallery } from '../../organisms/TemplateGallery';
import { TrialForm } from '../../organisms/TrialForm';
import {
  accountOf,
  copyright,
  defaultPlan,
  footerLinks,
  navLinks,
  trialOffer,
} from '../../data';

const SaasContent = ({ controls }: DemoPageProps) => {
  const t = useText();
  const [plan, setPlan] = useState(defaultPlan);
  const { elb } = controls;
  const account = accountOf[controls.persona];
  // Source views sit on a section's organism; no ancestor carries a click
  // action.
  const source = (organism: ReactElement) => (
    <ViewSource elb={elb}>{organism}</ViewSource>
  );

  return (
    // The persona's company account joins the user on every event of every
    // load, beside the user the persona menu tags.
    <div {...(account ? { 'data-elbuser': userAttribute({ account }) } : {})}>
      <OnePager
        header={
          <Header
            brand={
              <Link href="#offer" className="text-title-item">
                {t('Example Planner')}
              </Link>
            }
            links={navLinks}
            controls={<HeaderControls controls={controls} />}
          />
        }
        footer={<Footer links={footerLinks} copyright={copyright} />}
      >
        {/* Section anchors sit on the page's own containers, never on a
            source view or inside an organism. */}
        <div id="offer">{source(<PromotionBanner {...trialOffer} />)}</div>
        <div id="templates">{source(<TemplateGallery />)}</div>
        <div id="pricing">{source(<PricingTable onSelect={setPlan} />)}</div>
        {/* Keyed by plan, so another plan's trial is a fresh form. */}
        <VirtualPage id="trial">
          <ViewSource key={plan.id} elb={elb}>
            <TrialForm plan={plan} />
          </ViewSource>
        </VirtualPage>
        <VirtualPage id="billing" observe>
          {source(<Billing plan={plan} />)}
        </VirtualPage>
      </OnePager>
    </div>
  );
};

/**
 * The SaaS demo: a planning tool's site as one page, from the free-trial
 * promotion to the trial and the subscription its billing settings start and
 * cancel, every section tagged.
 */
export const SaasPage = ({ controls }: DemoPageProps) => (
  <LanguageProvider language={controls.language}>
    <SaasContent controls={controls} />
  </LanguageProvider>
);
