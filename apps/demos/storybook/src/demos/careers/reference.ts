import { references } from '../../shared/references';

/**
 * The application reference for a job: `ap_` and a random id, made the first
 * time the job is shown and kept for the page load, so `job apply`, both form
 * events and the hidden field carry one value. The prefix keeps it a string
 * when it is tagged.
 */
export const refFor = references('ap_');
