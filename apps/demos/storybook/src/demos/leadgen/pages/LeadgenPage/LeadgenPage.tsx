import type { ReactElement } from 'react';
import { ViewSource } from '@walkeros/explorer';
import { Link } from '../../../../shared/atoms/Link';
import type { DemoPageProps } from '../../../../shared/controls';
import { LanguageProvider, useText } from '../../../../shared/language';
import { Footer } from '../../../../shared/organisms/Footer';
import { Header, HeaderControls } from '../../../../shared/organisms/Header';
import { PromotionBanner } from '../../../../shared/organisms/PromotionBanner';
import { userAttribute } from '../../../../shared/personas';
import { OnePager, VirtualPage } from '../../../../shared/templates/OnePager';
import { CompanyAccount } from '../../organisms/CompanyAccount';
import { CustomerStories } from '../../organisms/CustomerStories';
import { LeadForm } from '../../organisms/LeadForm';
import {
  accountOf,
  copyright,
  footerLinks,
  navLinks,
  openHouse,
} from '../../data';

const LeadgenContent = ({ controls }: DemoPageProps) => {
  const t = useText();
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
    <div
      {...(account
        ? { 'data-elbuser': userAttribute({ account: account.id }) }
        : {})}
    >
      <OnePager
        header={
          <Header
            brand={
              <Link href="#openhouse" className="text-title-item">
                {t('Example Robotics')}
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
        <div id="openhouse">{source(<PromotionBanner {...openHouse} />)}</div>
        <div id="stories">{source(<CustomerStories />)}</div>
        <VirtualPage id="contact">{source(<LeadForm />)}</VirtualPage>
        <VirtualPage id="account">
          {source(
            <CompanyAccount
              account={account}
              opened={controls.auth === 'signup'}
            />,
          )}
        </VirtualPage>
      </OnePager>
    </div>
  );
};

/**
 * The lead gen demo: a robot maker's site as one page, from the Open House to
 * the sent request and the company account, every section tagged.
 */
export const LeadgenPage = ({ controls }: DemoPageProps) => (
  <LanguageProvider language={controls.language}>
    <LeadgenContent controls={controls} />
  </LanguageProvider>
);
