import { definePreviewAddon } from 'storybook/internal/csf';
import addonAnnotations from './preview';

// Export types for use in consuming applications
export type { WalkerOSAddon, DataElb } from './types.js';
export { dataElbArgTypes } from './types.js';
export { EVENTS } from './constants.js';

// CSF 4 projects register the addon in definePreview({ addons: [walkerOS()] }):
// there the preview annotations of main.ts addons are not applied.
export default () => definePreviewAddon(addonAnnotations);
