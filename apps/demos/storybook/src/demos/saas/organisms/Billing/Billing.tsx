import { useState, type FormEvent } from 'react';
import { Button } from '../../../../shared/atoms/Button';
import { Heading } from '../../../../shared/atoms/Heading';
import { formatPrice } from '../../../../shared/atoms/Price';
import { Select } from '../../../../shared/atoms/Select';
import { Text } from '../../../../shared/atoms/Text';
import { useText } from '../../../../shared/language';
import { FormField } from '../../../../shared/molecules/FormField';
import { StatusMessage } from '../../../../shared/molecules/StatusMessage';
import { createTrackingProps, tagger } from '../../../../shared/tagger';
import {
  cancelReasons,
  defaultPlan,
  subscription,
  type Plan,
} from '../../data';

export interface BillingProps {
  /** The plan picked in the pricing table, until "Start subscription" pins one. */
  plan?: Plan;
}

const boxClassName = 'rounded-lg border border-border bg-surface p-6';

/**
 * The product's billing settings. Until "Start subscription" they show the picked
 * plan with no tags, so scrolling never creates revenue, and a reload mutes
 * them again. "Start subscription" pins that plan and reveals two `subscription`
 * scopes side by side: the box sends `subscription start` once it is seen,
 * the plan nested, and the cancel form sends `subscription cancel` with the
 * reason once one is picked. A later pick in the pricing table changes
 * neither, and nothing remounts.
 */
export const Billing = ({ plan = defaultPlan }: BillingProps) => {
  const t = useText();
  const [subscribed, setSubscribed] = useState<Plan>();
  const [reason, setReason] = useState('');
  const [cancelled, setCancelled] = useState(false);

  // The form stays until walker.js has read its tags: the submit reaches the
  // document after React's handler.
  const cancel = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTimeout(() => setCancelled(true), 0);
  };

  return (
    <section className="mx-auto max-w-(--container) px-(--gutter) py-(--section-y)">
      <Heading level={2} variant="title-plan">
        {t('Billing')}
      </Heading>
      <Text className="mt-2">{t('In the product, after the trial.')}</Text>
      {!subscribed ? (
        <div className={`mt-6 max-w-2xl ${boxClassName}`}>
          <Text variant="ui" tone="fg">
            {t(plan.name)}, {formatPrice(plan.price)}{' '}
            {t('per month, plus VAT, billed monthly')}
          </Text>
          <Button
            variant="primary"
            onClick={() => setSubscribed(plan)}
            className="mt-4"
          >
            {t('Start subscription')}
          </Button>
        </div>
      ) : (
        <div className="mt-6 grid items-start gap-(--space-5) lg:grid-cols-2">
          <div
            {...createTrackingProps({
              entity: 'subscription',
              trigger: 'impression',
              action: 'start',
              data: { ...subscription, value: subscribed.price },
            })}
            className={boxClassName}
          >
            <Heading level={3} variant="title-item">
              {t('Your subscription')}
            </Heading>
            <div
              {...createTrackingProps({
                entity: 'plan',
                data: { id: subscribed.id, name: subscribed.name },
              })}
            >
              <StatusMessage tone="success" className="mt-4">
                {t(subscribed.name)} {t('is active.')}
              </StatusMessage>
            </div>
            <Text variant="small" className="mt-2">
              {t('Subscription')} {subscription.id}
            </Text>
          </div>
          {cancelled ? (
            <StatusMessage tone="info" role="status">
              {t('Your subscription is cancelled.')} {t(subscribed.name)}{' '}
              {t('stays active until the end of the billing period.')}
            </StatusMessage>
          ) : (
            <form
              onSubmit={cancel}
              {...tagger()
                .entity('subscription')
                // An unpicked reason stays out: the tagger writes it as
                // "undefined".
                .data({ id: subscription.id, ...(reason ? { reason } : {}) })
                .action('submit', 'cancel')
                .get()}
              className={boxClassName}
            >
              <Heading level={3} variant="title-item">
                {t('Cancel subscription')}
              </Heading>
              <FormField label="Why are you cancelling?" className="mt-4">
                {(id) => (
                  <Select
                    id={id}
                    name="reason"
                    required
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    options={[
                      { value: '', label: t('Choose a reason') },
                      ...cancelReasons.map(({ value, label }) => ({
                        value,
                        label: t(label),
                      })),
                    ]}
                  />
                )}
              </FormField>
              <Button variant="secondary" type="submit" className="mt-6">
                {t('Cancel subscription')}
              </Button>
            </form>
          )}
        </div>
      )}
    </section>
  );
};
