import { useState, type FormEvent } from 'react';
import { Button } from '../../../../shared/atoms/Button';
import { Heading } from '../../../../shared/atoms/Heading';
import { Input } from '../../../../shared/atoms/Input';
import { Text } from '../../../../shared/atoms/Text';
import { useText } from '../../../../shared/language';
import { FormField } from '../../../../shared/molecules/FormField';
import { StatusMessage } from '../../../../shared/molecules/StatusMessage';
import {
  createTrackingProps,
  propertyProps,
  tagger,
} from '../../../../shared/tagger';
import type { Job } from '../../data';
import { refFor } from '../../reference';

export interface ApplicationFormProps {
  /** The job applied for; none until "Apply now" on this page load. */
  job?: Job;
}

const sectionClassName =
  'mx-auto max-w-(--container) px-(--gutter) py-(--section-y)';

/**
 * The application form. Until "Apply now" it is a muted line with no tags,
 * so scrolling never starts an application, and a reload mutes it again.
 * Opened, the form is the `application` with its reference: it sends
 * `application start` once it is seen and `application submit` when sent,
 * the job nested. No typed value is tagged, and the CV uploads nothing.
 */
export const ApplicationForm = ({ job }: ApplicationFormProps) => {
  const t = useText();
  const [sent, setSent] = useState(false);

  if (!job)
    return (
      <section className={sectionClassName}>
        <Text className="mx-auto max-w-2xl text-center">
          {t('Choose Apply now on a job to open its form')}
        </Text>
      </section>
    );

  const reference = refFor(job.id);

  if (sent)
    return (
      <section className={sectionClassName}>
        <StatusMessage
          tone="success"
          role="status"
          className="mx-auto max-w-2xl"
        >
          {t('Thanks. Your application was sent with reference')} {reference}.{' '}
          {t(
            'From here the applicant tracking system reports received, interview, offer and hire, joined by this reference.',
          )}
        </StatusMessage>
      </section>
    );

  // The demo has no backend. The form stays until walker.js has read its
  // tags: the submit reaches the document after React's handler, and a
  // removed form has no application around it.
  const send = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTimeout(() => setSent(true), 0);
  };

  return (
    <section className={sectionClassName}>
      <form
        onSubmit={send}
        {...tagger()
          .entity('application')
          .data({ id: reference, method: 'form' })
          .action({ impression: 'start', submit: 'submit' })
          .get()}
        className="mx-auto max-w-2xl"
      >
        <Heading level={2} variant="title-plan">
          {t('Your application')}
        </Heading>
        <div
          {...createTrackingProps({ entity: 'job', data: { id: job.id } })}
          className="mt-4 rounded-lg border border-border bg-surface p-4"
        >
          <Text
            variant="ui"
            tone="fg"
            {...propertyProps('job', { title: job.title })}
          >
            {t(job.title)}
          </Text>
          <Text
            variant="small"
            {...propertyProps('job', { company: job.company })}
          >
            {t(job.company)}
          </Text>
        </div>
        <div className="mt-6 grid grid-cols-1 gap-y-6 sm:grid-cols-2 sm:gap-x-4">
          <FormField label="First name">
            {(id) => (
              <Input
                id={id}
                name="first-name"
                autoComplete="given-name"
                required
              />
            )}
          </FormField>
          <FormField label="Last name">
            {(id) => (
              <Input
                id={id}
                name="last-name"
                autoComplete="family-name"
                required
              />
            )}
          </FormField>
          <FormField label="Email address" className="sm:col-span-2">
            {(id) => (
              <Input
                id={id}
                type="email"
                name="email"
                autoComplete="email"
                required
              />
            )}
          </FormField>
          <FormField label="CV (optional)" className="sm:col-span-2">
            {(id) => <Input id={id} type="file" name="cv" />}
          </FormField>
        </div>
        <input type="hidden" name="reference" value={reference} />
        <Button variant="primary" type="submit" className="mt-6">
          {t('Send application')}
        </Button>
      </form>
    </section>
  );
};
