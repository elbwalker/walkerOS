import { useState } from 'react';
import { Button } from '../../../../shared/atoms/Button';
import { Heading } from '../../../../shared/atoms/Heading';
import { Link } from '../../../../shared/atoms/Link';
import { Text } from '../../../../shared/atoms/Text';
import { useText } from '../../../../shared/language';
import { StatusMessage } from '../../../../shared/molecules/StatusMessage';
import { shown } from '../../../../shared/shown';
import { createTrackingProps, propertyProps } from '../../../../shared/tagger';
import {
  bookingNumberFor,
  duration,
  offerKeys,
  offerSections,
  offers,
  type Offer,
} from '../../data';

export interface OfferDetailProps {
  offer?: Offer;
  /** Called on "Book now", which also scrolls to the booking. */
  onBook?: (offer: Offer) => void;
}

/**
 * One offer's page with the action box beside it. The page body sends `offer
 * view` once it is seen. The action box, a sibling of the body, holds two
 * sibling scopes, so neither lands on `offer view` and neither nests the
 * other: the `itinerary`, whose "Add to trip" sends `itinerary add`, and the
 * `booking` with its booking number, whose "Book now" sends `booking start`.
 */
export const OfferDetail = ({
  offer = offers[0],
  onBook,
}: OfferDetailProps) => {
  const t = useText();
  const [added, setAdded] = useState(false);

  return (
    <section className="mx-auto grid max-w-(--container) gap-10 px-(--gutter) py-(--section-y) lg:grid-cols-3">
      <article
        {...createTrackingProps({
          entity: 'offer',
          trigger: 'impression',
          action: 'view',
          data: { id: offer.id },
        })}
        className="lg:col-span-2"
      >
        <Text variant="eyebrow">{t(shown(offer.type))}</Text>
        <Heading
          level={2}
          variant="heading-md"
          className="mt-2"
          {...propertyProps('offer', { title: offer.title })}
        >
          {t(offer.title)}
        </Heading>
        <dl className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div>
            <Text as="dt" variant="small">
              {t('Location')}
            </Text>
            <Text
              as="dd"
              variant="ui"
              tone="fg"
              {...propertyProps('offer', { location: offer.location })}
            >
              {t(offer.location)}
            </Text>
          </div>
          <div>
            <Text as="dt" variant="small">
              {t('Type')}
            </Text>
            <Text
              as="dd"
              variant="ui"
              tone="fg"
              {...propertyProps('offer', { type: offer.type })}
            >
              {t(shown(offer.type))}
            </Text>
          </div>
          <div>
            <Text as="dt" variant="small">
              {t('Duration')}
            </Text>
            <Text as="dd" variant="ui" tone="fg">
              {t(duration(offer))}
            </Text>
          </div>
          <div>
            <Text as="dt" variant="small">
              {t('Price per person')}
            </Text>
            <Text
              as="dd"
              variant="ui"
              tone="fg"
              {...propertyProps('offer', {
                price: offer.price,
                currency: offer.currency,
              })}
            >
              {offer.price} {offer.currency}
            </Text>
          </div>
        </dl>
        {offerSections.map(({ heading, text }) => (
          <div key={heading} className="mt-8">
            <Heading level={3} variant="title-item">
              {t(heading)}
            </Heading>
            <Text className="mt-2">{t(text)}</Text>
          </div>
        ))}
      </article>
      {/* lg:mt-12 keeps the section's Code button clear of the box's corner. */}
      <aside className="self-start rounded-lg border border-border bg-surface p-6 lg:mt-12">
        <Heading level={3} variant="title-item">
          {t('Plan or book')}
        </Heading>
        <div
          {...createTrackingProps({
            entity: 'itinerary',
            data: offerKeys(offer),
          })}
          className="mt-4"
        >
          <Button
            variant="secondary"
            onClick={() => setAdded(true)}
            className="w-full"
            {...createTrackingProps({ trigger: 'click', action: 'add' })}
          >
            {t('Add to trip')}
          </Button>
          {/* Mounted while empty, so screen readers announce the line. */}
          <div role="status">
            {added && (
              <StatusMessage tone="success" variant="small" className="mt-2">
                {t('Added to your trip.')}
              </StatusMessage>
            )}
          </div>
        </div>
        <div
          {...createTrackingProps({
            entity: 'booking',
            data: { ...offerKeys(offer), id: bookingNumberFor(offer.id) },
          })}
          className="mt-4"
        >
          <Link
            variant="primary"
            href="#book"
            onClick={() => onBook?.(offer)}
            className="w-full"
            {...createTrackingProps({ trigger: 'click', action: 'start' })}
          >
            {t('Book now')}
          </Link>
        </div>
      </aside>
    </section>
  );
};
