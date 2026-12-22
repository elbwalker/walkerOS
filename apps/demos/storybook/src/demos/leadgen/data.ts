// The lead generation site's content: the robot maker Example Robotics, its
// Open House promotion, its customer stories, the contact form and the
// company account a new customer opens.

import type { NavLink } from '../../shared/molecules/NavLinks';
import type { FooterLink } from '../../shared/organisms/Footer';
import type { PersonaKey } from '../../shared/personas';
import { references } from '../../shared/references';

export const openHouse = {
  headline: 'Robot Lab Open House, tomorrow',
  subtitle: 'See our robots at work and bring a part you want to automate.',
  buttonText: 'Save a seat',
  ctaHref: '#contact',
  // Static English names, so the tags do not change with the language.
  promotion: { id: 'promo_openhouse', name: 'Open House', slot: 'hero' },
};

/** A customer story; untagged, it is content to filter. */
export interface Story {
  company: string;
  title: string;
  industry: string;
}

export const stories: Story[] = [
  {
    company: 'Example Metalworks',
    title: 'A welding cell that runs three shifts',
    industry: 'Manufacturing',
  },
  {
    company: 'Example Motors',
    title: 'Robots that load every press on the line',
    industry: 'Manufacturing',
  },
  {
    company: 'Example Parcel',
    title: 'Palletizing at night without overtime',
    industry: 'Logistics',
  },
  {
    company: 'Example Freight',
    title: 'One robot fleet for every warehouse',
    industry: 'Logistics',
  },
  {
    company: 'Example Bakery',
    title: 'Packing pastries at twice the pace',
    industry: 'Food',
  },
  {
    company: 'Example Dairy',
    title: 'Picking yogurt cups in a clean room',
    industry: 'Food',
  },
];

/** The stories' one filter: every industry holds two stories. */
export const industryFilter = {
  type: 'industry',
  label: 'Industry',
  options: [...new Set(stories.map(({ industry }) => industry))].map(
    (value) => ({ value, label: value }),
  ),
};

/** What a visitor can ask for, the lead's `type`. */
export const requests = [
  { value: 'demo', label: 'Book a demo' },
  { value: 'quote', label: 'Get a quote' },
  { value: 'contact', label: 'Ask a question' },
];

/** The site's one expected value of a lead, the contract's own figure. */
export const leadValue = { value: 2500, currency: 'EUR' };

export const contactForm = { id: 'contact-form', name: 'contact' };

/** The lead id for a form, the CRM's id standing in as `lead_` and a random id. */
export const leadIdFor = references('lead_');

/** A company account: the keys `account create` carries. */
export interface Account {
  id: string;
  name: string;
  industry: string;
  employees: number;
  plan: string;
}

export const newAccount: Account = {
  id: 'acc_4x7k2m9q',
  name: 'Example Works',
  industry: 'Manufacturing',
  employees: 120,
  plan: 'standard',
};

/** The company account each persona belongs to: Nina's, opened at her signup. */
export const accountOf: Partial<Record<PersonaKey, Account>> = {
  nina: newAccount,
};

/** The header's links, each to a section of the page. */
export const navLinks: NavLink[] = [
  { label: 'Open House', href: '#openhouse' },
  { label: 'Stories', href: '#stories' },
  { label: 'Contact', href: '#contact' },
  { label: 'Account', href: '#account' },
];

// The demo's footer links lead nowhere.
export const footerLinks: FooterLink[] = [
  'About us',
  'Products',
  'Service',
  'Imprint',
].map((label) => ({ label, href: '#' }));

export const copyright = '© Example Robotics. All rights reserved.';
