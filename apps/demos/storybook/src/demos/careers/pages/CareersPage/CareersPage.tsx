import { useEffect, useState, type ReactElement } from 'react';
import { ViewSource } from '@walkeros/explorer';
import { Link } from '../../../../shared/atoms/Link';
import type { DemoPageProps } from '../../../../shared/controls';
import { LanguageProvider, useText } from '../../../../shared/language';
import { Footer } from '../../../../shared/organisms/Footer';
import { Header, HeaderControls } from '../../../../shared/organisms/Header';
import { createTrackingProps } from '../../../../shared/tagger';
import { PromotionBanner } from '../../../../shared/organisms/PromotionBanner';
import { OnePager, VirtualPage } from '../../../../shared/templates/OnePager';
import { ApplicationForm } from '../../organisms/ApplicationForm';
import { ArriveFrom } from '../../organisms/ArriveFrom';
import { JobAd } from '../../organisms/JobAd';
import { JobBoard } from '../../organisms/JobBoard';
import {
  careerDay,
  copyright,
  footerLinks,
  jobs,
  navLinks,
  type Job,
} from '../../data';

const CareersContent = ({ controls }: DemoPageProps) => {
  const t = useText();
  const [selected, setSelected] = useState<Job>(jobs[0]);
  const [applying, setApplying] = useState<Job>();
  const { elb } = controls;
  // The page renders after load, so the browser finds no target for the hash
  // an arrival link carries; scroll to it below the sticky header.
  useEffect(() => {
    const target = document.getElementById(window.location.hash.slice(1));
    if (!target) return;
    const header = document.querySelector('header');
    window.scrollTo({
      top:
        target.getBoundingClientRect().top +
        window.scrollY -
        (header?.getBoundingClientRect().height ?? 0),
    });
  }, []);
  // Source views sit on a section's organism; no ancestor carries a click
  // action.
  const source = (organism: ReactElement) => (
    <ViewSource elb={elb}>{organism}</ViewSource>
  );

  return (
    <div {...createTrackingProps({ globals: { pagegroup: 'careers' } })}>
      <OnePager
        header={
          <Header
            brand={
              <Link href="#careerday" className="text-title-item">
                {t('Example Group')}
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
        <div id="careerday">{source(<PromotionBanner {...careerDay} />)}</div>
        <div id="arrive">
          <ArriveFrom />
        </div>
        <div id="jobs">{source(<JobBoard onSelect={setSelected} />)}</div>
        {/* Keyed by job, so another job's ad is new and sends its view. */}
        <VirtualPage id="job" observe>
          <ViewSource key={selected.id} elb={elb}>
            <JobAd job={selected} onApply={setApplying} />
          </ViewSource>
        </VirtualPage>
        <VirtualPage id="apply" observe>
          <ViewSource key={applying?.id} elb={elb}>
            <ApplicationForm job={applying} />
          </ViewSource>
        </VirtualPage>
      </OnePager>
    </div>
  );
};

/**
 * The careers demo: a career site as one page, from the job board to the
 * sent application, every section tagged.
 */
export const CareersPage = ({ controls }: DemoPageProps) => (
  <LanguageProvider language={controls.language}>
    <CareersContent controls={controls} />
  </LanguageProvider>
);
