import { fireEvent, render } from '@testing-library/react';
import { getAllEvents, getEvents } from '@walkeros/web-source-browser';
import { bookingNumberFor, dayFrom, offerKeys, offers } from '../../data';
import { BookingForm } from './BookingForm';

const [tour, lisbonBreak] = offers;

// Scrolling past the booking, or a reload, must never complete one.
it.each([
  { opened: 'with an offer', offer: tour },
  { opened: 'without an offer', offer: undefined },
])('no booking complete before Confirm booking, $opened', ({ offer }) => {
  const { container } = render(<BookingForm offer={offer} />);

  expect(
    getAllEvents(container).map(({ entity, action }) => `${entity} ${action}`),
  ).not.toContain('booking complete');
});

test('booking complete carries the chosen participants, insurance and value', () => {
  const { container, getByRole } = render(<BookingForm offer={lisbonBreak} />);
  fireEvent.change(getByRole('combobox', { name: 'Participants' }), {
    target: { value: '3' },
  });
  fireEvent.click(
    getByRole('checkbox', { name: 'Add travel insurance (no extra cost)' }),
  );
  fireEvent.click(getByRole('button', { name: 'Confirm booking' }));
  const confirmation = container.querySelector(
    '[data-elbaction="impression:complete"]',
  );
  if (!confirmation) throw new Error('Confirm booking showed no confirmation.');

  expect(getEvents(confirmation, 'impression')[0]?.data).toEqual({
    ...offerKeys(lisbonBreak),
    id: bookingNumberFor(lisbonBreak.id),
    start: dayFrom(1),
    end: dayFrom(4),
    participants: 3,
    insurance: true,
    value: 870,
  });
});
