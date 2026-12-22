// The travel site's content: Example Travel, its City breaks promotion, its
// offers in three cities and the booking numbers it hands to the booking
// system.

import type { WalkerOS } from '@walkeros/core';
import type { NavLink } from '../../shared/molecules/NavLinks';
import type { FooterLink } from '../../shared/organisms/Footer';
import { references } from '../../shared/references';

/**
 * An offer: its tagged keys, as the travel contract names them, then the page
 * text no tag carries.
 */
export interface Offer {
  id: string;
  type: 'experience' | 'destination';
  title: string;
  location: string;
  /** Per participant. */
  price: number;
  currency: string;
  /** 0 for a day out. */
  nights: number;
}

/** The keys an `offer` carries, without the untagged page text. */
export const offerKeys = ({
  id,
  type,
  title,
  location,
  price,
  currency,
}: Offer): WalkerOS.Properties => ({
  id,
  type,
  title,
  location,
  price,
  currency,
});

// The first offer is the travel contract's example but for its id, so the
// page and `getEvent('offer view')` agree. Every id starts with a letter, so
// a tag keeps it a string.
export const offers: Offer[] = [
  {
    id: 'T-101',
    type: 'experience',
    title: 'City walking tour',
    location: 'Lisbon',
    price: 60,
    currency: 'EUR',
    nights: 0,
  },
  {
    id: 'T-102',
    type: 'destination',
    title: 'Lisbon city break',
    location: 'Lisbon',
    price: 290,
    currency: 'EUR',
    nights: 3,
  },
  {
    id: 'T-103',
    type: 'experience',
    title: 'Coffee house walk',
    location: 'Vienna',
    price: 35,
    currency: 'EUR',
    nights: 0,
  },
  {
    id: 'T-104',
    type: 'destination',
    title: 'Vienna city break',
    location: 'Vienna',
    price: 320,
    currency: 'EUR',
    nights: 3,
  },
  {
    id: 'T-105',
    type: 'experience',
    title: 'Harbour kayak tour',
    location: 'Copenhagen',
    price: 55,
    currency: 'EUR',
    nights: 0,
  },
  {
    id: 'T-106',
    type: 'destination',
    title: 'Copenhagen city break',
    location: 'Copenhagen',
    price: 350,
    currency: 'EUR',
    nights: 3,
  },
];

/** How long an offer lasts, such as `3 nights`. */
export const duration = (offer: Offer) =>
  offer.nights ? `${offer.nights} nights` : '1 day';

/** The offers' one filter: every city holds two offers. */
export const offerFilter = {
  type: 'location',
  label: 'Location',
  options: [...new Set(offers.map(({ location }) => location))].map(
    (value) => ({ value, label: value }),
  ),
};

/** The offer page's text below its facts, the same for every offer. */
export const offerSections = [
  {
    heading: 'What you get',
    text: 'A local host, a small group and time to explore on your own.',
  },
  {
    heading: 'Good to know',
    text: 'Free cancellation until the day before you travel.',
  },
];

/**
 * The local calendar day `days` after `now`, written YYYY-MM-DD. Built from
 * local date parts: `toISOString` gives the UTC day, one day off around
 * midnight.
 */
export const dayFrom = (days: number, now = new Date()) => {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  return [day.getFullYear(), day.getMonth() + 1, day.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-');
};

/**
 * The booking number for an offer: `bk_` and a random id, made the first time
 * the offer's page is shown and kept for the page load, so `booking start`,
 * the booking form and `booking complete` carry one value.
 */
export const bookingNumberFor = references('bk_');

export const cityBreaks = {
  headline: 'City breaks, from tomorrow',
  subtitle:
    'Three nights in Lisbon, Vienna or Copenhagen, or a day out with a local host.',
  buttonText: 'See offers',
  ctaHref: '#offers',
  // Static English names, so the tags do not change with the language.
  promotion: { id: 'promo_citybreaks', name: 'City breaks', slot: 'hero' },
};

/** The header's links, each to a section of the page. */
export const navLinks: NavLink[] = [
  { label: 'City breaks', href: '#citybreaks' },
  { label: 'Offers', href: '#offers' },
  { label: 'Details', href: '#offer' },
  { label: 'Book', href: '#book' },
];

// The demo's footer links lead nowhere.
export const footerLinks: FooterLink[] = ['About us', 'Help', 'Imprint'].map(
  (label) => ({ label, href: '#' }),
);

export const copyright = '© Example Travel. All rights reserved.';
