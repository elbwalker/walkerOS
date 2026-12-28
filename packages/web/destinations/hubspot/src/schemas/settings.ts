import { schemas, z } from '@walkeros/core/dev';

const { ValueSchema } = schemas.MappingSchemas;

export const SettingsSchema = z
  .object({
    hubId: z
      .string()
      .regex(/^\d+$/)
      .describe(
        'The Hub ID of the HubSpot account, the number in its tracking code (js.hs-scripts.com/12345678.js). Event names get its prefix, pe12345678_, by themselves',
      ),
    region: z
      .string()
      .regex(/^[a-z]+\d+$/)
      .describe(
        'The data center in the address of the tracking code: eu1 for js-eu1.hs-scripts.com. Leave it out for js.hs-scripts.com',
      )
      .optional(),
    businessUnitId: z
      .string()
      .regex(/^\d+$/)
      .describe(
        'The brand (business unit) in the address of the tracking code, behind ?businessUnitId=',
      )
      .optional(),
    identify: ValueSchema.describe(
      'The contact, a mapping value that resolves to { email, properties }, read with every event that is sent. HubSpot updates the contact with that email or creates it',
    ).optional(),
  })
  .strict();

export type Settings = z.infer<typeof SettingsSchema>;
