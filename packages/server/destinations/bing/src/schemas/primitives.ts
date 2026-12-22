import { z } from '@walkeros/core/dev';

/**
 * Bing UET CAPI event type. `pageLoad` for page views, `custom` for all
 * other conversion events.
 * https://learn.microsoft.com/en-us/advertising/guides/uet-conversion-api-integration
 */
export const EventTypeSchema = z.enum(['pageLoad', 'custom']);

/**
 * adStorageConsent: `G` when granted, `D` when denied. Defaults to `G`
 * when the event reaches the destination (pre-filtered via consent rules),
 * and to `D` when a mapping names it and resolves to nothing.
 */
export const AdStorageConsentSchema = z.enum(['G', 'D']);
