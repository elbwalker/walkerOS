// The careers site's content: the employer Example Group with its
// subsidiaries, its jobs, the Career Day promotion and the links a visitor
// arrives by.

import type { WalkerOS } from '@walkeros/core';
import type { NavLink } from '../../shared/molecules/NavLinks';
import type { FooterLink } from '../../shared/organisms/Footer';

/**
 * A job: its tagged keys, as the recruiting contract names them, then the
 * page text no tag carries.
 */
export interface Job {
  id: string;
  title: string;
  company: string;
  category: string;
  level: string;
  location: string;
  type: string;
  contract: string;
  /** `own` for this site's form, `ats` for the applicant tracking system's. */
  form: 'own' | 'ats';
  workplace: string;
  /** The yearly salary band; a job may show none. */
  band?: string;
}

/** The keys a `job` entity carries, without the untagged page text. */
export const jobKeys = ({
  id,
  title,
  company,
  category,
  level,
  location,
  type,
  contract,
}: Job): WalkerOS.Properties => ({
  id,
  title,
  company,
  category,
  level,
  location,
  type,
  contract,
});

// The first job is the recruiting contract's example, so the page and
// `getEvent('job view')` agree.
export const jobs: Job[] = [
  {
    id: 'J-1001',
    title: 'Data Analyst',
    company: 'Example Digital',
    category: 'Data & Analytics',
    level: 'professional',
    location: 'Hamburg',
    type: 'full-time',
    contract: 'permanent',
    form: 'own',
    workplace: 'hybrid',
    band: '55,000 to 65,000 EUR',
  },
  {
    id: 'J-1002',
    title: 'Senior Software Engineer',
    company: 'Example Digital',
    category: 'Software Development',
    level: 'senior',
    location: 'Hamburg',
    type: 'full-time',
    contract: 'permanent',
    form: 'own',
    workplace: 'remote',
    band: '75,000 to 90,000 EUR',
  },
  {
    id: 'J-1003',
    title: 'Apprenticeship IT Specialist',
    company: 'Example Digital',
    category: 'IT',
    level: 'apprenticeship',
    location: 'Hamburg',
    type: 'full-time',
    contract: 'temporary',
    form: 'own',
    workplace: 'onsite',
    band: '14,400 to 16,800 EUR',
  },
  {
    id: 'J-1004',
    title: 'Working Student Marketing',
    company: 'Example Health',
    category: 'Marketing',
    level: 'student',
    location: 'Munich',
    type: 'part-time',
    contract: 'temporary',
    form: 'ats',
    workplace: 'hybrid',
    band: '15,600 to 18,000 EUR',
  },
  {
    id: 'J-1005',
    title: 'Warehouse Team Lead',
    company: 'Example Logistics',
    category: 'Logistics',
    level: 'leadership',
    location: 'Hamburg',
    type: 'full-time',
    contract: 'permanent',
    form: 'own',
    workplace: 'onsite',
    band: '48,000 to 56,000 EUR',
  },
  {
    id: 'J-1006',
    title: 'Customer Service Agent',
    company: 'Example Health',
    category: 'Customer Service',
    level: 'professional',
    location: 'Munich',
    type: 'part-time',
    contract: 'temporary',
    form: 'ats',
    workplace: 'remote',
  },
  {
    id: 'J-1007',
    title: 'HR Internship (6 months)',
    company: 'Example Logistics',
    category: 'HR',
    level: 'internship',
    location: 'Hamburg',
    type: 'full-time',
    contract: 'temporary',
    form: 'own',
    workplace: 'hybrid',
    band: '19,200 EUR',
  },
  {
    id: 'J-1008',
    title: 'Medical Technician',
    company: 'Example Health',
    category: 'Medical Technology',
    level: 'professional',
    location: 'Munich',
    type: 'full-time',
    contract: 'permanent',
    form: 'ats',
    workplace: 'onsite',
    band: '46,000 to 52,000 EUR',
  },
];

/** The ad's text below its facts, the same for every job of the demo. */
export const adSections = [
  {
    heading: 'Your tasks',
    text: 'You own your work from the first idea to the daily routine, together with a team that shares its results.',
  },
  {
    heading: 'Your profile',
    text: 'You bring experience in the field or the wish to learn it, and you like to work with others.',
  },
  {
    heading: 'What we offer',
    text: 'Flexible hours, a training budget and a team that welcomes you from the first day.',
  },
];

export type JobFilter = 'level' | 'location' | 'company';

// The Level chips are buckets of the jobs' own levels, which the tags keep.
const levelBuckets: Record<string, string> = {
  apprenticeship: 'entry',
  student: 'entry',
  internship: 'entry',
  professional: 'professional',
  senior: 'professional',
  leadership: 'leadership',
};

/** The option of filter `type` a job falls under. */
export const optionOf = (type: JobFilter, job: Job) =>
  type === 'level' ? levelBuckets[job.level] : job[type];

const valuesOf = (type: JobFilter) =>
  [...new Set(jobs.map((job) => job[type]))].map((value) => ({
    value,
    label: value,
  }));

/**
 * The job board's filters: each `type` is a job key; a Level option is a
 * bucket of levels, the others a value of the key on some job.
 */
export const jobFilters: {
  type: JobFilter;
  label: string;
  options: { value: string; label: string }[];
}[] = [
  {
    type: 'level',
    label: 'Level',
    options: [
      { value: 'entry', label: 'Entry level' },
      { value: 'professional', label: 'Professional' },
      { value: 'leadership', label: 'Leadership' },
    ],
  },
  { type: 'location', label: 'Location', options: valuesOf('location') },
  { type: 'company', label: 'Company', options: valuesOf('company') },
];

export const careerDay = {
  headline: 'Career Day, Hamburg, tomorrow',
  subtitle: 'Meet the teams of Example Group and ask them anything.',
  buttonText: 'See open jobs',
  ctaHref: '#jobs',
  // Static English names, so the tags do not change with the language.
  promotion: { id: 'promo_careerday', name: 'Career Day', slot: 'hero' },
};

/** A place a visitor comes from: the parameters its link adds. */
export interface Arrival {
  label: string;
  params: string;
  /** The section the visitor lands on. */
  hash: string;
}

export const arrivals: Arrival[] = [
  {
    label: 'Job board A',
    params:
      'utm_source=jobboard-a&utm_medium=jobboard&utm_campaign=data-analyst',
    hash: '#job',
  },
  {
    label: 'Social ad',
    params:
      'utm_source=social-a&utm_medium=paid-social&utm_campaign=apprenticeship',
    hash: '#jobs',
  },
  {
    label: 'Career Day QR code',
    params: 'utm_source=career-day&utm_medium=event&utm_campaign=career-day',
    hash: '#jobs',
  },
];

/** The applicant tracking system's own form for a job, given the reference. */
export const atsUrl = (jobId: string, reference: string) =>
  `https://ats.example.com/apply/${jobId}?ref=${reference}`;

/** The header's links, each to a section of the page. */
export const navLinks: NavLink[] = [
  { label: 'Career Day', href: '#careerday' },
  { label: 'Jobs', href: '#jobs' },
  { label: 'Job ad', href: '#job' },
  { label: 'Apply', href: '#apply' },
];

// The demo's footer links lead nowhere.
export const footerLinks: FooterLink[] = [
  'About us',
  'Benefits',
  'Locations',
  'Imprint',
].map((label) => ({ label, href: '#' }));

export const copyright = '© Example Group. All rights reserved.';
