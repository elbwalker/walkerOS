import { useState } from 'react';
import { assign } from '@walkeros/core';
import { Badge } from '../../../../shared/atoms/Badge';
import { Button } from '../../../../shared/atoms/Button';
import { Heading } from '../../../../shared/atoms/Heading';
import { Link } from '../../../../shared/atoms/Link';
import { Text } from '../../../../shared/atoms/Text';
import { useText } from '../../../../shared/language';
import { OrderItem } from '../../molecules/OrderItem';
import { StatusMessage } from '../../../../shared/molecules/StatusMessage';
import { SummaryRow } from '../../molecules/SummaryRow';
import {
  order as defaultOrder,
  orderItems,
  type CartItem,
  type OrderContent,
} from '../../data';
import { propertyProps } from '../../tagging';
import { createTrackingProps, type DataElb } from '../../../../shared/tagger';

export interface OrderCompleteProps {
  /** The buyer pressed Confirm order on this page load. */
  confirmed?: boolean;
  order?: OrderContent;
  items?: CartItem[];
  dataElb?: DataElb;
}

const sectionClassName =
  'mx-auto max-w-(--container) px-(--gutter) py-(--section-y)';

/**
 * The order page. Until Confirm order it is a muted line with no tags, so
 * scrolling never sends `order complete`, and a reload hides it again, so a
 * persona switch never repeats it. Confirmed, the order sends its completion
 * once (`impression`) and offers "Cancel order", the demo's stand-in for the
 * refund a shop system sends.
 */
export const OrderComplete = ({
  confirmed = false,
  order = defaultOrder,
  items = orderItems,
  dataElb,
}: OrderCompleteProps) => {
  const { id, status, title, text, trackingNumber, summary, address, payment } =
    order;
  const t = useText();
  const [cancelled, setCancelled] = useState(false);
  const trackingProps = createTrackingProps(
    assign({ context: { shopping: 'complete' } }, dataElb),
  );

  if (!confirmed)
    return (
      <section className={sectionClassName}>
        <Text className="mx-auto max-w-2xl text-center">
          {t('Confirm your order to see this page.')}
        </Text>
      </section>
    );

  // The button stays until walker.js has read its tags: the click reaches
  // the document after React's handler, and a removed button has no order
  // around it.
  const cancel = () => {
    setTimeout(() => setCancelled(true), 0);
  };

  return (
    <section {...trackingProps} className={sectionClassName}>
      <div
        {...createTrackingProps({
          entity: 'order',
          trigger: 'impression',
          action: 'complete',
          data: { id },
        })}
        className="mx-auto max-w-2xl"
      >
        <StatusMessage tone="success" variant="small" textTone="fg-2">
          {t(status)}
        </StatusMessage>
        <Heading level={2} variant="heading-lg" className="mt-2">
          {t(title)}
        </Heading>
        <Text className="mt-2">{t(text)}</Text>

        <dl className="mt-16">
          <Text as="dt" variant="ui" tone="fg">
            {t('Tracking number')}
          </Text>
          <Text as="dd" variant="ui" tone="fg" className="mt-2 font-semibold">
            {trackingNumber}
          </Text>
        </dl>

        <ul className="mt-6 divide-y divide-border border-t border-border">
          {items.map((item) => (
            <OrderItem key={item.id} item={item} />
          ))}
        </ul>

        <dl className="space-y-6 border-t border-border pt-6">
          {summary.map((line) => (
            <SummaryRow key={line.label} entity="order" line={line} />
          ))}
        </dl>

        <dl className="mt-16 grid grid-cols-2 gap-x-4">
          <div>
            <Text as="dt" variant="ui" tone="fg">
              {t('Shipping Address')}
            </Text>
            <dd className="mt-2">
              <address className="not-italic">
                {address.lines.map((line) => (
                  <Text
                    key={line}
                    as="span"
                    variant="ui"
                    className="block font-normal"
                  >
                    {t(line)}
                  </Text>
                ))}
                <Text
                  as="span"
                  variant="ui"
                  className="block font-normal"
                  {...propertyProps('order', { 'shipping-city': address.city })}
                >
                  {t(address.city)}
                </Text>
                <Text
                  as="span"
                  variant="ui"
                  className="block font-normal"
                  {...propertyProps('order', {
                    'shipping-country': address.country,
                  })}
                >
                  {t(address.country)}
                </Text>
              </address>
            </dd>
          </div>
          <div>
            <Text as="dt" variant="ui" tone="fg">
              {t('Payment Information')}
            </Text>
            <dd className="mt-2 flex items-start gap-4">
              <Badge>{t(payment.brand)}</Badge>
              <div>
                <Text variant="ui" tone="fg" className="font-normal">
                  {t(`Ending with ${payment.ending}`)}
                </Text>
                <Text variant="ui" className="font-normal">
                  {t(`Expires ${payment.expires}`)}
                </Text>
              </div>
            </dd>
          </div>
        </dl>

        <div className="mt-16 flex flex-wrap items-start justify-between gap-4 border-t border-border py-6">
          {cancelled ? (
            <StatusMessage tone="success" role="status">
              {t('Order cancelled. The refund is on its way.')}
            </StatusMessage>
          ) : (
            <div>
              <Button
                variant="secondary"
                onClick={cancel}
                {...createTrackingProps({ trigger: 'click', action: 'refund' })}
              >
                {t('Cancel order')}
              </Button>
              <Text variant="small" className="mt-2 font-normal">
                {t('Simulates the refund your shop system sends')}
              </Text>
            </div>
          )}
          <Link variant="link">
            {t('Continue Shopping')} <span aria-hidden="true">→</span>
          </Link>
        </div>
      </div>
    </section>
  );
};
