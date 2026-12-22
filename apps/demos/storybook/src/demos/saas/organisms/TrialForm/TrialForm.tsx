import { useState, type FormEvent } from 'react';
import { Button } from '../../../../shared/atoms/Button';
import { Heading } from '../../../../shared/atoms/Heading';
import { Input } from '../../../../shared/atoms/Input';
import { formatPrice } from '../../../../shared/atoms/Price';
import { Text } from '../../../../shared/atoms/Text';
import { useText } from '../../../../shared/language';
import { FormField } from '../../../../shared/molecules/FormField';
import { StatusMessage } from '../../../../shared/molecules/StatusMessage';
import { createTrackingProps, tagger } from '../../../../shared/tagger';
import { defaultPlan, trialDays, trialEnd, type Plan } from '../../data';

export interface TrialFormProps {
  /** The plan on trial, picked in the pricing table. */
  plan?: Plan;
}

const sectionClassName =
  'mx-auto max-w-(--container) px-(--gutter) py-(--section-y)';

/**
 * The free trial form, the `trial` with its end: it sends `trial start` when
 * sent, the plan nested. No typed value is tagged.
 */
export const TrialForm = ({ plan = defaultPlan }: TrialFormProps) => {
  const t = useText();
  const [sent, setSent] = useState(false);

  if (sent)
    return (
      <section className={sectionClassName}>
        <StatusMessage
          tone="success"
          role="status"
          className="mx-auto max-w-2xl"
        >
          {t('Your free trial of')} {t(plan.name)}{' '}
          {t('has started. It runs for')} {trialDays} {t('days.')}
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
          .entity('trial')
          .data({ end: trialEnd })
          .action('submit', 'start')
          .get()}
        className="mx-auto max-w-2xl"
      >
        <Heading level={2} variant="title-plan">
          {t('Start your free trial')}
        </Heading>
        <div
          {...createTrackingProps({
            entity: 'plan',
            data: { id: plan.id, name: plan.name },
          })}
          className="mt-4 rounded-lg border border-border bg-surface p-4"
        >
          <Text variant="ui" tone="fg">
            {t(plan.name)}
          </Text>
          <Text variant="small">
            {t('Free for')} {trialDays} {t('days, then')}{' '}
            {formatPrice(plan.price)} {t('per month')}
          </Text>
        </div>
        <div className="mt-6 grid grid-cols-1 gap-y-6 sm:grid-cols-2 sm:gap-x-4">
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
          <FormField label="Company name">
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
        <Button variant="primary" type="submit" className="mt-6">
          {t('Start free trial')}
        </Button>
      </form>
    </section>
  );
};
