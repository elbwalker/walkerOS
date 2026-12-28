import { z } from '@walkeros/core/dev';
import { ACTIVITY } from '../floodlight/activity';

/**
 * GA4 Mapping Schema
 * Event-level mapping for GA4
 */
export const GA4MappingSchema = z.object({});

/**
 * Google Ads Mapping Schema
 * Event-level mapping for Google Ads
 */
export const AdsMappingSchema = z.object({
  label: z
    .string()
    .describe(
      "Conversion label for this event, sent as send_to <conversionId>/<label>. Only a rule with a label sends a Google Ads conversion; the rule's name is never taken as one",
    )
    .optional(),
  purchase: z
    .boolean()
    .describe(
      'Send the event to Google Ads as purchase instead of conversion. Google reads cart data (items, aw_merchant_id) only from a purchase; the mapped data never switches it on',
    )
    .optional(),
});

const activity = z
  .string()
  .regex(ACTIVITY, 'Must be <group>/<activity>+<counting method>');

/**
 * Floodlight Mapping Schema
 * Event-level mapping for Floodlight
 */
export const FloodlightMappingSchema = z.object({
  activity: z
    .union([activity, z.array(activity).min(1)])
    .describe(
      'The Floodlight activity this event counts for: group tag string, activity tag string and counting method (like sales/purch0+transactions), sent as send_to <advertiserId>/<activity>. Write the method in small letters. A list counts the event for each. Only a rule with an activity sends to Floodlight',
    )
    .optional(),
});

/**
 * GTM Mapping Schema
 * Event-level mapping for GTM (empty - GTM uses dataLayer directly)
 */
export const GTMMappingSchema = z.object({});

/**
 * Gtag Mapping Schema
 * Tool-specific event-level mappings
 */
export const MappingSchema = z.object({
  ga4: GA4MappingSchema.describe('GA4-specific event mapping').optional(),
  ads: AdsMappingSchema.describe(
    'Google Ads-specific event mapping',
  ).optional(),
  floodlight: FloodlightMappingSchema.describe(
    'Floodlight-specific event mapping',
  ).optional(),
  gtm: GTMMappingSchema.describe('GTM-specific event mapping').optional(),
});

/**
 * Type inference from MappingSchema
 */
export type Mapping = z.infer<typeof MappingSchema>;
