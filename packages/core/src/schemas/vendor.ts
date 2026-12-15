/**
 * A step package's `vendor.json`: the vendor facts its examples, settings
 * schema and code cannot carry, each with the page it was read from.
 */

import { z, toJsonSchema } from './validation';

export const VENDOR_FACTS_FILE = 'vendor.json';

export const VendorSourceSchema = z
  .strictObject({
    url: z
      .url({ protocol: /^https$/ })
      .describe('https address of the vendor page the fact was read from'),
    read: z.iso.date().describe('Day the page was read, as YYYY-MM-DD'),
    quote: z
      .string()
      .min(1)
      .describe('Verbatim text from the page that states the fact'),
  })
  .describe('Where the fact was read');

export const VendorFactSchema = z
  .strictObject({
    id: z
      .string()
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
      .describe('Kebab-case name of the fact, unique within the file'),
    claim: z.string().min(1).describe('The fact, in one plain sentence'),
    source: VendorSourceSchema,
    recheck: z.iso
      .date()
      .optional()
      .describe('Day to read the source again, as YYYY-MM-DD'),
  })
  .describe('One vendor fact with its source');

export const VendorFactsSchema = z
  .strictObject({
    facts: z
      .array(VendorFactSchema)
      .min(1)
      .describe('The facts the package relies on'),
  })
  .superRefine(({ facts }, ctx) => {
    const seen = new Set<string>();
    facts.forEach(({ id }, i) => {
      if (seen.has(id))
        ctx.addIssue({
          code: 'custom',
          message: `duplicate fact id ${id}`,
          path: ['facts', i, 'id'],
        });
      seen.add(id);
    });
  })
  .describe('Vendor facts of a step package, read from its vendor.json');

export type VendorFacts = z.infer<typeof VendorFactsSchema>;
export type VendorFact = z.infer<typeof VendorFactSchema>;

export const vendorFactsJsonSchema = toJsonSchema(VendorFactsSchema);
