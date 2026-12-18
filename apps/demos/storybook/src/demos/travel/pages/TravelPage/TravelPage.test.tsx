import { fireEvent, render, within } from '@testing-library/react';
import { testControls } from '../../../__fixtures__/controls';
import { TravelPage } from './TravelPage';

// jsdom does not scroll; an in-page link calls window.scrollTo.
beforeEach(() => {
  jest.spyOn(window, 'scrollTo').mockImplementation(() => {});
});

// The page, `view`, which clicks "View offer" on one card, and the confirmed
// booking's root, if one shows.
const renderPage = () => {
  const page = render(<TravelPage controls={testControls()} />);
  const view = (title: string) => {
    const card = page.getByRole('heading', { name: title }).closest('li');
    if (!card) throw new Error(`The offers have no ${title} card.`);
    fireEvent.click(within(card).getByRole('link', { name: 'View offer' }));
  };
  const confirmation = () =>
    page.container.querySelector('[data-elbaction="impression:complete"]');
  return { ...page, view, confirmation };
};

// A confirmation mounted again would open the booked offer's form again, and
// a second Confirm would send `booking complete` twice for one booking.
test('View offer on another offer keeps the confirmed booking', () => {
  const { confirmation, getByRole, view } = renderPage();

  fireEvent.click(getByRole('link', { name: 'Book now' }));
  fireEvent.click(getByRole('button', { name: 'Confirm booking' }));
  const confirmed = confirmation();
  view('Coffee house walk');

  expect(confirmed).not.toBeNull();
  expect(confirmation()).toBe(confirmed);
});

// One booking number is one booking: booking another offer and coming back
// shows the confirmed booking again, never a fresh form to confirm twice.
test('Book now again after another offer shows the confirmed booking, not its form', () => {
  const { confirmation, getByRole, queryByRole, view } = renderPage();
  const bookNow = () =>
    fireEvent.click(getByRole('link', { name: 'Book now' }));

  bookNow();
  fireEvent.click(getByRole('button', { name: 'Confirm booking' }));
  const confirmed = confirmation();
  view('Coffee house walk');
  bookNow();
  view('City walking tour');
  bookNow();

  expect(confirmed).not.toBeNull();
  expect(confirmation()).toBe(confirmed);
  expect(queryByRole('button', { name: 'Confirm booking' })).toBeNull();
});
