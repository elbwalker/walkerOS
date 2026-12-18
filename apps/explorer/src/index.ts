// Registers the walkeros:* vendor logos with Iconify, for FlowMap stage icons
import './components/atoms/icons/icons';

// Ready-to-use demos
export { Playground } from './components/demos/playground/Playground';
export type { PlaygroundProps } from './components/demos/playground/Playground';

// Organisms
export { LiveCode } from './components/organisms/live-code';
export type { LiveCodeProps } from './components/organisms/live-code';

// Molecules
export { CodeBox } from './components/molecules/code-box';
export { CodeDiffBox } from './components/molecules/code-diff-box';
export type { CodeDiffBoxProps } from './components/molecules/code-diff-box';
export { CodeSnippet } from './components/molecules/code-snippet';
export {
  FlowMap,
  flowMapProps,
  proofRows,
} from './components/molecules/flow-map';
export { FlowProof } from './components/molecules/flow-proof';
export { FlowView } from './components/molecules/flow-view';
export { PropertyTable } from './components/molecules/property-table';
export { StepExample } from './components/molecules/step-example';
export type { CodeBoxProps, CodeBoxTab } from './components/molecules/code-box';
export { CodeView } from './components/molecules/code-view';
export type {
  CodeViewProps,
  CodeViewTab,
} from './components/molecules/code-view';
export type { CodeSnippetProps } from './components/molecules/code-snippet';
export type {
  FlowMapOptions,
  FlowMapProps,
  FlowProvider,
  FlowStageConfig,
  ProofCell,
  ProofRow,
} from './components/molecules/flow-map';
export type { FlowProofProps } from './components/molecules/flow-proof';
export type {
  FlowViewPart,
  FlowViewProps,
} from './components/molecules/flow-view';
export type { PropertyTableProps } from './components/molecules/property-table';
export type { StepExampleProps } from './components/molecules/step-example';

export { ViewSource } from './components/molecules/view-source';
export type { ViewSourceProps } from './components/molecules/view-source';

// Atoms
export { CodeStatic } from './components/atoms/code-static';
export type { CodeStaticProps } from './components/atoms/code-static';

// Utils
export { isMonacoCancellation } from './utils/is-monaco-cancellation';

// `$`-ref completion builders (no Monaco dependency) for reuse in custom inputs
export {
  getVariableCompletions,
  getEnvCompletions,
  getStoreCompletions,
  getFlowCompletions,
  getSecretCompletions,
  getMappingPathCompletions,
  getContractCompletions,
} from './utils/monaco-walkeros-completions';
export type { CompletionEntry } from './utils/monaco-walkeros-completions';

// Cursor-scoped `$`-ref gate + JSON path helper. One pure gate shared by Monaco
// (subPath derived live) and Form fields (subPath passed statically).
export { allowedRefKinds } from './utils/allowed-ref-kinds';
export type { RefKind } from './utils/allowed-ref-kinds';
export { getJsonPathAtOffset } from './utils/monaco-json-path';

// Monaco Editor code theme (one dark theme; code surfaces are dark islands)
export { registerTheme, ELB_THEME_DARK } from './themes';

// Monaco Editor type (re-exported for consumers of callbacks that receive a
// Monaco instance — e.g. `CodeBox.beforeMount(monaco)`. Raw `Editor` / `DiffEditor`
// components stay private — use CodeBox / CodeDiffBox molecules instead).
export type { Monaco } from '@monaco-editor/react';

// Monaco Editor type registration
export {
  registerWalkerOSTypes,
  initializeMonacoTypes,
  loadPackageTypes,
  loadTypeLibraryFromURL,
  setPackageTypesBaseUrl,
  resolveTypesUrl,
} from './utils/monaco-types';
export type { LoadPackageTypesOptions } from './utils/monaco-types';

// Monaco JSON Schema registry
export {
  registerJsonSchema,
  unregisterJsonSchema,
  generateModelPath,
} from './utils/monaco-json-schema';

// Schema enrichment
export {
  enrichSchema,
  type MonacoSchemaExtension,
} from './utils/monaco-schema-enrichment';
export { enrichFlowConfigSchema } from './utils/monaco-schema-flow-config';
export { getEnrichedContractSchema } from './utils/monaco-schema-contract';
export { getVariablesSchema } from './utils/monaco-schema-variables';

// walkerOS reference decorations
export {
  findWalkerOSReferences,
  applyWalkerOSDecorations,
  registerWalkerOSDecorationStyles,
  REFERENCE_PATTERNS,
} from './utils/monaco-walkeros-decorations';

// IntelliSense types
export type { IntelliSenseContext, PackageInfo } from './types/intellisense';

// IntelliSense providers
export {
  registerWalkerOSProviders,
  disposeWalkerOSProviders,
  setIntelliSenseContext,
  removeIntelliSenseContext,
} from './utils/monaco-walkeros-providers';
export { validateWalkerOSReferences } from './utils/monaco-walkeros-markers';
export { extractFlowIntelliSenseContext } from './utils/monaco-intellisense-flow-extractor';
