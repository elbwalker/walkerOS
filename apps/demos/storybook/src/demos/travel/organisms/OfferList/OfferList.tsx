import { useState } from 'react';
import { Badge } from '../../../../shared/atoms/Badge';
import { Heading } from '../../../../shared/atoms/Heading';
import { Link } from '../../../../shared/atoms/Link';
import { Text } from '../../../../shared/atoms/Text';
import { useText } from '../../../../shared/language';
import { FilterChips, toggle } from '../../../../shared/molecules/FilterChips';
import { shown } from '../../../../shared/shown';
import { createTrackingProps, propertyProps } from '../../../../shared/tagger';
import {
  duration,
  offerFilter,
  offers as defaultOffers,
  type Offer,
} from '../../data';

export interface OfferListProps {
  offers?: Offer[];
  /** Called on "View offer", which also scrolls to the offer's page. */
  onSelect?: (offer: Offer) => void;
}

/**
 * The offers under one Location filter, whose picks combine with OR. Each
 * card is an `offer` that sends `offer visible` once it is seen and `offer
 * click` on "View offer", with its place in the whole list, so a filter never
 * changes it. A filtered card stays mounted, hidden, so it registers once.
 */
export const OfferList = ({
  offers = defaultOffers,
  onSelect,
}: OfferListProps) => {
  const t = useText();
  const [picks, setPicks] = useState<readonly string[]>([]);

  return (
    <section className="mx-auto max-w-(--container) px-(--gutter) py-(--section-y)">
      <Heading level={2} variant="title-plan">
        {t('Offers')}
      </Heading>
      <div className="mt-6">
        <FilterChips
          {...offerFilter}
          selected={picks}
          onToggle={(value) => setPicks((current) => toggle(current, value))}
        />
      </div>
      <ul
        {...propertyProps('offer', { list: 'Offers' })}
        className="mt-8 grid gap-(--space-5) sm:grid-cols-2 lg:grid-cols-3"
      >
        {offers.map((offer, index) => (
          <li
            key={offer.id}
            hidden={picks.length > 0 && !picks.includes(offer.location)}
            {...createTrackingProps({
              entity: 'offer',
              trigger: 'impression',
              action: 'visible',
              data: { id: offer.id, position: index + 1 },
            })}
            className="flex flex-col rounded-lg border border-border bg-surface p-4"
          >
            <div>
              <Badge {...propertyProps('offer', { type: offer.type })}>
                {t(shown(offer.type))}
              </Badge>
            </div>
            <Heading
              level={3}
              variant="title-card"
              className="mt-3"
              {...propertyProps('offer', { title: offer.title })}
            >
              {t(offer.title)}
            </Heading>
            <Text
              variant="small"
              className="mt-1"
              {...propertyProps('offer', { location: offer.location })}
            >
              {t(offer.location)} · {t(duration(offer))}
            </Text>
            <Text
              variant="ui"
              tone="fg"
              className="mt-3"
              {...propertyProps('offer', {
                price: offer.price,
                currency: offer.currency,
              })}
            >
              {offer.price} {offer.currency} {t('per person')}
            </Text>
            <Link
              variant="link"
              href="#offer"
              onClick={() => onSelect?.(offer)}
              className="mt-auto pt-4"
              {...createTrackingProps({ trigger: 'click', action: 'click' })}
            >
              {t('View offer')}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
};
