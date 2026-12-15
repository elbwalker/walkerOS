import { z } from '@walkeros/core/dev';

/** GA4 measurement id of a web data stream. */
export const MeasurementIdSchema = z.string().regex(/^G-[A-Z0-9]+$/);

/** A consent map: true or unset for the default, an object, or false. */
export const ConsentModeSchema = z.union([
  z.boolean(),
  z.record(z.string(), z.union([z.string(), z.array(z.string())])),
]);
