// The SaaS site's content: the planning tool Example Planner, its free-trial
// promotion, its templates and plans, the trial and the subscription its
// billing settings start and cancel, and the company account of each persona.

import type { NavLink } from '../../shared/molecules/NavLinks';
import type { FooterLink } from '../../shared/organisms/Footer';
import type { PersonaKey } from '../../shared/personas';
import { shown } from '../../shared/shown';

export const trialOffer = {
  headline: 'Try Business free for 14 days',
  subtitle: 'No card needed. Cancel any time.',
  buttonText: 'See plans',
  ctaHref: '#pricing',
  // Static English names, so the tags do not change with the language.
  promotion: { id: 'promo_trial', name: 'Free trial', slot: 'hero' },
};

/** A template; untagged, it is content to filter. */
export interface Template {
  name: string;
  team: string;
  text: string;
}

export const templates: Template[] = [
  {
    name: 'Product launch',
    team: 'marketing',
    text: 'Plan every step from the first idea to launch day.',
  },
  {
    name: 'Content calendar',
    team: 'marketing',
    text: 'Plan posts, articles and videos week by week.',
  },
  {
    name: 'Sprint planning',
    team: 'engineering',
    text: 'Pick the work for the next two weeks and track it.',
  },
  {
    name: 'Bug tracker',
    team: 'engineering',
    text: 'Collect bugs, sort them and close them.',
  },
  {
    name: 'Team onboarding',
    team: 'operations',
    text: 'Welcome new colleagues with a clear first month.',
  },
  {
    name: 'Event planning',
    team: 'operations',
    text: 'Plan venues, guests and tasks for your next event.',
  },
];

/** The templates' one filter: every team holds two templates. */
export const teamFilter = {
  type: 'team',
  label: 'Team',
  options: [...new Set(templates.map(({ team }) => team))].map((value) => ({
    value,
    label: shown(value),
  })),
};

/** A plan: its tagged id and name, then the page text no tag carries. */
export interface Plan {
  id: string;
  name: string;
  /** EUR per month, without VAT: the subscription's `value`. */
  price: number;
  users: string;
  popular?: boolean;
}

// Business is the saas contract's example, so the trial form, the
// subscription and `getEvent('subscription start')` agree.
export const defaultPlan: Plan = {
  id: 'business',
  name: 'Business',
  price: 49,
  users: 'Up to 25 users',
  popular: true,
};

export const plans: Plan[] = [
  { id: 'starter', name: 'Starter', price: 9, users: 'Up to 3 users' },
  defaultPlan,
  { id: 'scale', name: 'Scale', price: 99, users: 'Unlimited users' },
];

export const trialDays = 14;

/**
 * When a trial started on this page load ends. Computed once per load, so
 * every render tags the same time; the page never shows it.
 */
export const trialEnd = new Date(
  Date.now() + trialDays * 24 * 60 * 60 * 1000,
).toISOString();

/**
 * The subscription the billing system confirms. Its id stays fixed, the
 * contract's example; its `value` is the plan's price.
 */
export const subscription = {
  id: 'sub_9f21',
  currency: 'EUR',
  interval: 'month',
};

/** Why an account cancels, the `reason` of `subscription cancel`. */
export const cancelReasons = [
  { value: 'too expensive', label: 'Too expensive' },
  { value: 'missing feature', label: 'A feature is missing' },
  { value: 'other tool', label: 'Switching to another tool' },
];

/**
 * The company account each persona belongs to: Lisa and Sam share one, Nina's
 * is new. Never all digits: a tag value of digits arrives as a number.
 */
export const accountOf: Partial<Record<PersonaKey, string>> = {
  lisa: '0e8c78ea9d97a7b8185e8632',
  sam: '0e8c78ea9d97a7b8185e8632',
  nina: 'a3f9c2e71b4d8065f2c9e1d7',
};

/** The header's links, each to a section of the page. */
export const navLinks: NavLink[] = [
  { label: 'Templates', href: '#templates' },
  { label: 'Pricing', href: '#pricing' },
  { label: 'Free trial', href: '#trial' },
  { label: 'Billing', href: '#billing' },
];

// The demo's footer links lead nowhere.
export const footerLinks: FooterLink[] = [
  'Product',
  'Security',
  'Help',
  'Imprint',
].map((label) => ({ label, href: '#' }));

export const copyright = '© Example Planner. All rights reserved.';
