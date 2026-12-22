import { z } from '@walkeros/core/dev';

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
  gtm: GTMMappingSchema.describe('GTM-specific event mapping').optional(),
});

/**
 * Type inference from MappingSchema
 */
export type Mapping = z.infer<typeof MappingSchema>;
