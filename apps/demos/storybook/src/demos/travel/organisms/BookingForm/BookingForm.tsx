import { useState, type FormEvent } from 'react';
import { Button } from '../../../../shared/atoms/Button';
import { Heading } from '../../../../shared/atoms/Heading';
import { Input } from '../../../../shared/atoms/Input';
import { Select } from '../../../../shared/atoms/Select';
import { Text } from '../../../../shared/atoms/Text';
import { useText } from '../../../../shared/language';
import { FormField } from '../../../../shared/molecules/FormField';
import { StatusMessage } from '../../../../shared/molecules/StatusMessage';
import { createTrackingProps } from '../../../../shared/tagger';
import { bookingNumberFor, dayFrom, offerKeys, type Offer } from '../../data';

export interface BookingFormProps {
  /** The offer booked; none until "Book now" on this page load. */
  offer?: Offer;
}

const sectionClassName =
  'mx-auto max-w-(--container) px-(--gutter) py-(--section-y)';

const participantCounts = [1, 2, 3, 4];

/**
 * The booking. Until "Book now" it is a muted line with no tags, so scrolling
 * never completes a booking, and a reload mutes it again. Opened, the form
 * carries no tag: the lead traveller, participants and insurance, the hidden
 * booking number and "Confirm booking". Confirmed, the `booking` sends
 * `booking complete` once it is seen, with the chosen values and its days
 * counted from tomorrow.
 */
export const BookingForm = ({ offer }: BookingFormProps) => {
  const t = useText();
  const [participants, setParticipants] = useState(2);
  const [insurance, setInsurance] = useState(false);
  const [confirmed, setConfirmed] = useState(false);

  if (!offer)
    return (
      <section className={sectionClassName}>
        <Text className="mx-auto max-w-2xl text-center">
          {t('Choose Book now on an offer to start a booking.')}
        </Text>
      </section>
    );

  const bookingNumber = bookingNumberFor(offer.id);
  const value = offer.price * participants;

  if (confirmed)
    return (
      <section className={sectionClassName}>
        <div
          {...createTrackingProps({
            entity: 'booking',
            trigger: 'impression',
            action: 'complete',
            data: {
              ...offerKeys(offer),
              id: bookingNumber,
              start: dayFrom(1),
              end: dayFrom(1 + offer.nights),
              participants,
              insurance,
              value,
            },
          })}
          className="mx-auto max-w-2xl"
        >
          <StatusMessage tone="success" role="status">
            {t('Booking confirmed. Your booking number is')} {bookingNumber}.{' '}
            {t(
              'The booking system keeps this number too, so its records of the booking join these events.',
            )}
          </StatusMessage>
        </div>
      </section>
    );

  // The demo has no backend, and the form carries no tag, so Confirm shows
  // the confirmation at once.
  const confirm = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setConfirmed(true);
  };

  return (
    <section className={sectionClassName}>
      <form onSubmit={confirm} className="mx-auto max-w-2xl">
        <Heading level={2} variant="title-plan">
          {t('Your booking')}
        </Heading>
        <div className="mt-4 rounded-lg border border-border bg-surface p-4">
          <Text variant="ui" tone="fg">
            {t(offer.title)}, {t(offer.location)}
          </Text>
          <Text variant="small">
            {t(
              offer.nights
                ? `From tomorrow, ${offer.nights} nights`
                : 'Tomorrow',
            )}
          </Text>
        </div>
        <fieldset className="mt-6">
          <legend className="text-title-item text-fg">
            {t('Lead traveller')}
          </legend>
          <div className="mt-4 grid grid-cols-1 gap-y-6 sm:grid-cols-2 sm:gap-x-4">
            <FormField label="First name">
              {(id) => (
                <Input id={id} name="first-name" autoComplete="given-name" />
              )}
            </FormField>
            <FormField label="Last name">
              {(id) => (
                <Input id={id} name="last-name" autoComplete="family-name" />
              )}
            </FormField>
          </div>
        </fieldset>
        <FormField label="Participants" className="mt-6">
          {(id) => (
            <Select
              id={id}
              name="participants"
              value={String(participants)}
              onChange={(event) => setParticipants(Number(event.target.value))}
              options={participantCounts.map((count) => ({
                value: String(count),
                label: t(count === 1 ? '1 person' : `${count} people`),
              }))}
            />
          )}
        </FormField>
        <label className="mt-6 flex items-center gap-2">
          <input
            type="checkbox"
            name="insurance"
            checked={insurance}
            onChange={(event) => setInsurance(event.target.checked)}
          />
          <Text as="span" variant="ui" tone="fg">
            {t('Add travel insurance (no extra cost)')}
          </Text>
        </label>
        <dl className="mt-6 flex justify-between border-t border-border pt-4">
          <Text as="dt" variant="ui" tone="fg">
            {t('Total')}
          </Text>
          <Text as="dd" variant="ui" tone="fg" className="font-semibold">
            {value} {offer.currency}
          </Text>
        </dl>
        <input type="hidden" name="booking" value={bookingNumber} />
        <Button variant="primary" type="submit" className="mt-6">
          {t('Confirm booking')}
        </Button>
      </form>
    </section>
  );
};
