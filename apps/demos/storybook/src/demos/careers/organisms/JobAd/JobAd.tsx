import { useState, type MouseEvent } from 'react';
import { Heading } from '../../../../shared/atoms/Heading';
import { Link } from '../../../../shared/atoms/Link';
import { Text } from '../../../../shared/atoms/Text';
import { useText } from '../../../../shared/language';
import { ShareButton } from '../../../../shared/molecules/ShareButton';
import { StatusMessage } from '../../../../shared/molecules/StatusMessage';
import { shown } from '../../../../shared/shown';
import { createTrackingProps, propertyProps } from '../../../../shared/tagger';
import { adSections, atsUrl, jobKeys, jobs, type Job } from '../../data';
import { refFor } from '../../reference';

export interface JobAdProps {
  job?: Job;
  /** Called on "Apply now" for a job with this site's own form. */
  onApply?: (job: Job) => void;
}

const taggedFacts: {
  label: string;
  key: 'category' | 'level' | 'location' | 'type' | 'contract';
}[] = [
  { label: 'Category', key: 'category' },
  { label: 'Level', key: 'level' },
  { label: 'Location', key: 'location' },
  { label: 'Type', key: 'type' },
  { label: 'Contract', key: 'contract' },
];

/**
 * One job's ad with the apply box beside it. The ad body sends `job view`
 * once it is seen, and its Share sends `job share`. The apply box is a `job`
 * scope of its own, a sibling of the body, so the application it nests never
 * lands on `job view`; "Apply now" sends `job apply` with the application
 * reference. A job whose form the applicant tracking system hosts links there
 * with the reference.
 */
export const JobAd = ({ job = jobs[0], onApply }: JobAdProps) => {
  const t = useText();
  const [handedOver, setHandedOver] = useState(false);
  const reference = refFor(job.id);
  const ats = job.form === 'ats';

  const apply = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!ats) {
      onApply?.(job);
      return;
    }
    // The demo stays on the page; the caption says what the link does.
    event.preventDefault();
    setHandedOver(true);
  };

  return (
    <section className="mx-auto grid max-w-(--container) gap-10 px-(--gutter) py-(--section-y) lg:grid-cols-3">
      <article
        {...createTrackingProps({
          entity: 'job',
          trigger: 'impression',
          action: 'view',
          data: { id: job.id },
        })}
        className="lg:col-span-2"
      >
        <Text
          variant="eyebrow"
          {...propertyProps('job', { company: job.company })}
        >
          {t(job.company)}
        </Text>
        <Heading
          level={2}
          variant="heading-md"
          className="mt-2"
          {...propertyProps('job', { title: job.title })}
        >
          {t(job.title)}
        </Heading>
        <dl className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {taggedFacts.map(({ label, key }) => (
            <div key={key}>
              <Text as="dt" variant="small">
                {t(label)}
              </Text>
              <Text
                as="dd"
                variant="ui"
                tone="fg"
                {...propertyProps('job', { [key]: job[key] })}
              >
                {t(shown(job[key]))}
              </Text>
            </div>
          ))}
          <div>
            <Text as="dt" variant="small">
              {t('Workplace')}
            </Text>
            <Text as="dd" variant="ui" tone="fg">
              {t(shown(job.workplace))}
            </Text>
          </div>
          {job.band && (
            <div>
              <Text as="dt" variant="small">
                {t('Salary')}
              </Text>
              <Text as="dd" variant="ui" tone="fg">
                {t(job.band)}
              </Text>
            </div>
          )}
        </dl>
        {adSections.map(({ heading, text }) => (
          <div key={heading} className="mt-8">
            <Heading level={3} variant="title-item">
              {t(heading)}
            </Heading>
            <Text className="mt-2">{t(text)}</Text>
          </div>
        ))}
        {/* Scoped: only Share's own click carries `method`, never `job view`. */}
        <ShareButton hash="job" scoped={{ method: 'link' }} className="mt-8" />
      </article>
      {/* lg:mt-12 keeps the section's Code button clear of the box's corner. */}
      <aside
        {...createTrackingProps({ entity: 'job', data: jobKeys(job) })}
        className="self-start rounded-lg border border-border bg-surface p-6 lg:mt-12"
      >
        <Heading level={3} variant="title-item">
          {t('Apply for this job')}
        </Heading>
        <Link
          variant="primary"
          href={ats ? atsUrl(job.id, reference) : '#apply'}
          onClick={apply}
          className="mt-4 w-full"
          {...createTrackingProps({ trigger: 'click', action: 'apply' })}
        >
          {t('Apply now')}
        </Link>
        <Text
          variant="small"
          className="mt-3"
          {...createTrackingProps({
            entity: 'application',
            data: { id: reference, method: ats ? 'ats' : 'form' },
          })}
        >
          {t('Reference for this application:')} {reference}{' '}
          {t('(a random id)')}
        </Text>
        {handedOver && (
          <StatusMessage
            tone="info"
            role="status"
            variant="small"
            textTone="fg-2"
            className="mt-3"
          >
            {t(
              'Simulates the hand-over to a form the applicant tracking system hosts: the link carries the reference, and this page sees no submit.',
            )}
          </StatusMessage>
        )}
      </aside>
    </section>
  );
};
