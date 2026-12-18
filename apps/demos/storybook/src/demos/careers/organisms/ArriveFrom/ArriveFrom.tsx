import { Heading } from '../../../../shared/atoms/Heading';
import { Link } from '../../../../shared/atoms/Link';
import { Text } from '../../../../shared/atoms/Text';
import { useText } from '../../../../shared/language';
import { arrivals as defaultArrivals, type Arrival } from '../../data';

export interface ArriveFromProps {
  arrivals?: Arrival[];
}

/** The current search with the arrival's parameters set; `user=` stays. */
const arrivalHref = (search: string, { params, hash }: Arrival) => {
  const merged = new URLSearchParams(search);
  new URLSearchParams(params).forEach((value, key) => merged.set(key, value));
  return `?${merged.toString()}${hash}`;
};

/**
 * Stand-ins for the sites a visitor comes from. A link opens this page again
 * with its campaign parameters, so the next session start carries them. No
 * tags: the cards are other sites.
 */
export const ArriveFrom = ({ arrivals = defaultArrivals }: ArriveFromProps) => {
  const t = useText();
  return (
    <section className="mx-auto max-w-(--container) px-(--gutter) py-(--section-y)">
      <Heading level={2} variant="title-plan">
        {t('Arrive from')}
      </Heading>
      <Text className="mt-2">
        {t(
          'Open this page as a visitor from another site: the session start carries its campaign.',
        )}
      </Text>
      <ul className="mt-6 grid gap-(--space-5) sm:grid-cols-3">
        {arrivals.map((arrival) => (
          <li key={arrival.label}>
            <Link
              href={arrivalHref(window.location.search, arrival)}
              className="block h-full rounded-lg border border-border bg-surface p-4 hover:border-border-strong"
            >
              <Text as="span" variant="ui" tone="fg" className="font-semibold">
                {t(arrival.label)}
              </Text>
              <Text
                as="span"
                variant="small"
                className="mt-2 block break-all font-mono"
              >
                ?{arrival.params}
                {arrival.hash}
              </Text>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
};
