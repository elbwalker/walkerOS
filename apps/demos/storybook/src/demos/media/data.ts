// The media site's content: its sections, their titles and the rows the
// "Add row" button appends.

import type { NavLink } from '../../shared/molecules/NavLinks';
import type { FooterLink } from '../../shared/organisms/Footer';
import type { PromotionTags } from '../../shared/organisms/PromotionBanner';

/** A piece in a row; its id is what a click on its tile sends. */
export interface MediaItem {
  id: string;
  title: string;
  alt?: string;
}

/** A row of pieces of one format, such as series or movies. */
export interface MediaRow {
  title: string;
  contentType: string;
  items: MediaItem[];
}

/** The header's links, each to a section of the page. */
export const navLinks: NavLink[] = [
  { label: 'Series', href: '#series' },
  { label: 'Movies', href: '#films' },
  { label: 'Documentaries', href: '#documentaries' },
  { label: 'Kids', href: '#promotion' },
  { label: 'Watch', href: '#watch' },
];

export const hero = {
  title: 'Life in Code',
  subtitle: 'Balancing Passion and Work',
  buttonText: 'Explore Now',
  ctaHref: '#watch',
};

// The hero promotes the piece the Watch section plays. Static English names,
// so the tags do not change with the language.
export const heroPromotion: PromotionTags = {
  id: 'promo_life_in_code',
  name: 'Life in Code',
  slot: 'hero',
};

/**
 * The piece of the Watch section and its video: one id on the content and on
 * every video event, so a plan joins the play to the piece. 30 seconds, so
 * the bouncing mark hits a corner at 25 and 75 percent.
 */
export const video = {
  id: 'C_12345',
  title: 'Life in Code',
  duration: 30,
};

/** The filter over the rows; each value is a row's content type. */
export const contentTypeOptions = [
  { value: 'series', label: 'Series' },
  { value: 'movie', label: 'Movies' },
  { value: 'documentary', label: 'Documentaries' },
];

export const topSeries: MediaRow = {
  title: 'Our Top Series',
  contentType: 'series',
  items: [
    { id: 'C_10001', title: 'Debugging Dreams' },
    { id: 'C_10002', title: 'Return of the Bug' },
    { id: 'C_10003', title: 'Code Wars' },
    { id: 'C_10004', title: 'Data Diaries' },
    { id: 'C_10005', title: 'Sleepless in Stack Overflow' },
  ],
};

export const filmRecommendations: MediaRow = {
  title: 'Movie Recommendations',
  contentType: 'movie',
  items: [
    { id: 'C_20001', title: 'Inside Server-Side Valley' },
    { id: 'C_20002', title: 'A Beautiful Code' },
    { id: 'C_20003', title: 'The Art of Refactoring' },
    { id: 'C_20004', title: 'The Pragmatic Programmer' },
    { id: 'C_20005', title: 'A Journey into Agile' },
  ],
};

export const promotion = {
  headline: 'Activate Kids Mode',
  subtitle: 'Create a safe space for younger viewers.',
  buttonText: 'Activate Now',
};

export const kidsPromotion: PromotionTags = {
  id: 'promo_kids_mode',
  name: 'Activate Kids Mode',
  slot: 'banner',
};

export const documentaries: MediaRow = {
  title: 'Exciting Documentaries and Reports',
  contentType: 'documentary',
  items: [
    { id: 'C_30001', title: 'The Future of Tech' },
    { id: 'C_30002', title: 'AI Revolution' },
    { id: 'C_30003', title: 'Open Source Stories' },
    { id: 'C_30004', title: 'Digital Transformation' },
  ],
};

// Rows appended at runtime by the "Add row" button. Cycled so repeated clicks
// keep producing fresh, tagged content; a piece shown again keeps its id.
export const extraRows: MediaRow[] = [
  {
    title: 'Trending Now',
    contentType: 'series',
    items: [
      { id: 'C_40001', title: 'The Nightly Build' },
      { id: 'C_40002', title: 'Merge Conflict' },
      { id: 'C_40003', title: 'Ship It' },
      { id: 'C_40004', title: 'Rubber Duck Tales' },
    ],
  },
  {
    title: 'New Releases',
    contentType: 'movie',
    items: [
      { id: 'C_40005', title: 'Null and Void' },
      { id: 'C_40006', title: 'The Big O' },
      { id: 'C_40007', title: 'Race Condition' },
      { id: 'C_40008', title: 'Off By One' },
    ],
  },
  {
    title: 'Because You Watched',
    contentType: 'series',
    items: [
      { id: 'C_40009', title: 'Kernel Panic' },
      { id: 'C_40010', title: 'The Legacy System' },
      { id: 'C_40011', title: 'Hotfix Heroes' },
      { id: 'C_40012', title: 'Semver Saga' },
    ],
  },
];

// The demo's footer links lead nowhere.
export const footerLinks: FooterLink[] = [
  'About',
  'Help',
  'Kids Mode',
  'Imprint',
].map((label) => ({ label, href: '#' }));

export const copyright = '© Media Platform. All rights reserved.';
