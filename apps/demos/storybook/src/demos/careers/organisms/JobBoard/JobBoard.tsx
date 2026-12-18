import { useRef, useState } from 'react';
import { Badge } from '../../../../shared/atoms/Badge';
import { Button } from '../../../../shared/atoms/Button';
import { Heading } from '../../../../shared/atoms/Heading';
import { Link } from '../../../../shared/atoms/Link';
import { Text } from '../../../../shared/atoms/Text';
import { useText } from '../../../../shared/language';
import { FilterChips, toggle } from '../../../../shared/molecules/FilterChips';
import { StatusMessage } from '../../../../shared/molecules/StatusMessage';
import { shown } from '../../../../shared/shown';
import { createTrackingProps, propertyProps } from '../../../../shared/tagger';
import {
  jobFilters,
  jobs as defaultJobs,
  optionOf,
  type Job,
  type JobFilter,
} from '../../data';

export interface JobBoardProps {
  jobs?: Job[];
  /** Called on "View job", which also scrolls to the job ad. */
  onSelect?: (job: Job) => void;
}

const noPicks: Record<JobFilter, readonly string[]> = {
  level: [],
  location: [],
  company: [],
};

/**
 * The open jobs under a filter per job key. A job shows when it matches every
 * filter with a pick, and any pick within one; when none does, a notice and
 * "Clear filters" stand in for the list, and neither sends an event. Each card
 * is a `job` that sends `job visible` once it is seen and `job click` on "View
 * job", with its place in the whole list, so a filter never changes it.
 */
export const JobBoard = ({ jobs = defaultJobs, onSelect }: JobBoardProps) => {
  const t = useText();
  const [picks, setPicks] = useState(noPicks);
  const chips = useRef<HTMLDivElement>(null);
  const filteredOut = (job: Job) =>
    jobFilters.some(
      ({ type }) =>
        picks[type].length > 0 && !picks[type].includes(optionOf(type, job)),
    );
  const noMatch = jobs.every(filteredOut);
  const clear = () => {
    setPicks(noPicks);
    // The button goes with the notice, so focus returns to the filters.
    chips.current?.querySelector('input')?.focus();
  };

  return (
    <section className="mx-auto max-w-(--container) px-(--gutter) py-(--section-y)">
      <Heading level={2} variant="title-plan">
        {t('Open jobs')}
      </Heading>
      <div ref={chips} className="mt-6 flex flex-wrap gap-x-10 gap-y-4">
        {jobFilters.map(({ type, label, options }) => (
          <FilterChips
            key={type}
            label={label}
            type={type}
            options={options}
            selected={picks[type]}
            onToggle={(value) =>
              setPicks((current) => ({
                ...current,
                [type]: toggle(current[type], value),
              }))
            }
          />
        ))}
      </div>
      {/* Mounted while empty, so screen readers announce the notice. */}
      <div role="status">
        {noMatch && (
          <StatusMessage tone="info" className="mt-8">
            {t('No jobs match these filters.')}
          </StatusMessage>
        )}
      </div>
      {noMatch && (
        <Button variant="secondary" onClick={clear} className="mt-4">
          {t('Clear filters')}
        </Button>
      )}
      <ul
        hidden={noMatch}
        {...propertyProps('job', { list: 'Job board' })}
        className="mt-8 grid gap-(--space-5) sm:grid-cols-2 lg:grid-cols-4"
      >
        {jobs.map((job, index) => (
          // A filtered card stays mounted, so its impression fires once.
          <li
            key={job.id}
            hidden={filteredOut(job)}
            {...createTrackingProps({
              entity: 'job',
              trigger: 'impression',
              action: 'visible',
              data: {
                id: job.id,
                category: job.category,
                contract: job.contract,
                position: index + 1,
              },
            })}
            className="flex flex-col rounded-lg border border-border bg-surface p-4"
          >
            <Text
              variant="small"
              {...propertyProps('job', { company: job.company })}
            >
              {t(job.company)}
            </Text>
            <Heading
              level={3}
              variant="title-card"
              className="mt-1"
              {...propertyProps('job', { title: job.title })}
            >
              {t(job.title)}
            </Heading>
            <Text
              variant="small"
              className="mt-2"
              {...propertyProps('job', {
                location: job.location,
                level: job.level,
                type: job.type,
              })}
            >
              {[job.location, job.level, job.type]
                .map((value) => t(shown(value)))
                .join(' · ')}
            </Text>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Badge>{t(shown(job.workplace))}</Badge>
              {job.band && (
                <Text as="span" variant="small">
                  {t(job.band)}
                </Text>
              )}
            </div>
            <Link
              variant="link"
              href="#job"
              onClick={() => onSelect?.(job)}
              className="mt-auto pt-4"
              {...createTrackingProps({ trigger: 'click', action: 'click' })}
            >
              {t('View job')}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
};
