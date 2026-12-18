import { useState, type FormEvent } from 'react';
import { Button } from '../../../../shared/atoms/Button';
import { Heading } from '../../../../shared/atoms/Heading';
import { Input } from '../../../../shared/atoms/Input';
import { Select } from '../../../../shared/atoms/Select';
import { Text } from '../../../../shared/atoms/Text';
import { useText } from '../../../../shared/language';
import { FormField } from '../../../../shared/molecules/FormField';
import { StatusMessage } from '../../../../shared/molecules/StatusMessage';
import { createTrackingProps, tagger } from '../../../../shared/tagger';
import { contactForm, leadIdFor, leadValue, requests } from '../../data';

const sectionClassName =
  'mx-auto max-w-(--container) px-(--gutter) py-(--section-y)';

/**
 * The "Talk to us" form, the `lead` with its id, the visitor's request type
 * and the site's expected value: it sends `lead submit` when sent, the form
 * nested. No typed value is tagged.
 */
export const LeadForm = () => {
  const t = useText();
  const [type, setType] = useState('');
  const [sent, setSent] = useState(false);
  const leadId = leadIdFor(contactForm.id);

  if (sent)
    return (
      <section className={sectionClassName}>
        <StatusMessage
          tone="success"
          role="status"
          className="mx-auto max-w-2xl"
        >
          {t('Thanks. Your request was sent with reference')} {leadId}.{' '}
          {t(
            'From here the CRM reports the won deal, joined by this reference.',
          )}
        </StatusMessage>
      </section>
    );

  // The demo has no backend. The form stays until walker.js has read its
  // tags: the submit reaches the document after React's handler.
  const send = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTimeout(() => setSent(true), 0);
  };

  return (
    <section className={sectionClassName}>
      <form
        onSubmit={send}
        {...tagger()
          .entity('lead')
          // An unset type stays out: the tagger writes it as "undefined".
          .data({ id: leadId, ...(type ? { type } : {}), ...leadValue })
          .action('submit', 'submit')
          .get()}
        className="mx-auto max-w-2xl"
      >
        <div {...createTrackingProps({ entity: 'form', data: contactForm })}>
          <Heading level={2} variant="title-plan">
            {t('Talk to us')}
          </Heading>
        </div>
        <div className="mt-6 grid grid-cols-1 gap-y-6 sm:grid-cols-2 sm:gap-x-4">
          <FormField label="What can we do for you?" className="sm:col-span-2">
            {(id) => (
              <Select
                id={id}
                name="request"
                required
                value={type}
                onChange={(event) => setType(event.target.value)}
                options={[
                  { value: '', label: t('Choose one') },
                  ...requests.map(({ value, label }) => ({
                    value,
                    label: t(label),
                  })),
                ]}
              />
            )}
          </FormField>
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
          <FormField label="Work email">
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
          <FormField label="Company">
            {(id) => (
              <Input
                id={id}
                name="company"
                autoComplete="organization"
                required
              />
            )}
          </FormField>
        </div>
        <Text variant="small" className="mt-6">
          {t('Reference for this request:')} {leadId} {t('(a random id)')}
        </Text>
        <input type="hidden" name="reference" value={leadId} />
        <Button variant="primary" type="submit" className="mt-6">
          {t('Send request')}
        </Button>
      </form>
    </section>
  );
};
