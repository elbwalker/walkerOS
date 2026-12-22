/**
 * Resolves the docs-as-code tags at build time, so a page ships only its own
 * slices of a tested flow file instead of the whole file:
 *
 * - `<FlowSlice feature="id" />` and `<FlowExample feature="id" />` render a
 *   feature of packages/cli/examples/flow-complete.json. FlowSlice with an
 *   object or array value becomes a `figure.flow-slice` holding a `CodeView`
 *   (label: the JSON Pointer) and a `figcaption` with the feature note and a
 *   guide link; a scalar value becomes a plain paragraph. FlowExample becomes
 *   a `figure.flow-example` holding a `StepExample` and a caption naming the
 *   example and its step.
 * - `<FlowSlice recipe="id" part="id" />` renders a part of a recipe in
 *   packages/core/recipes as a `figure.flow-slice` too, labelled `flow.json`:
 *   the value nested in its keys from below its flow (from the root for a
 *   pointer outside `/flows/`), captioned with the part note and its owner
 *   pages.
 * - `<RecipeFlow id="id" />` becomes a `figure.recipe-flow` holding explorer's
 *   `FlowView`, `<RecipeProof id="id" />` a `figure.recipe-proof` holding
 *   `FlowProof`, and `<RecipeFacts id="id" />` Markdown: what the recipe
 *   needs with each provider's page, when to use it and when to skip it, and
 *   the recipes that build on it.
 *
 * A person new to walkerOS cannot read a recipe's ids and pointers, so no
 * tag shows them; the Markdown twin carries them for agents.
 *
 * website/src/rehype/export-flow-snippets.ts finds the figures by class in
 * the Markdown export, which is converted from the rendered HTML.
 *
 * An unknown feature, recipe or part id, a pointer that does not resolve, a
 * missing example, a bad attribute or an inline usage fails the build with
 * file and line; so does a recipe page whose title or description is not the
 * recipe's question or summary. Before any page, every recipe must have its
 * page and the docs it names (website/src/remark/recipe-docs.ts).
 *
 * Registered under the docs `beforeDefaultRemarkPlugins`. The manifest is
 * read from cli source, so no cli build is needed; the recipes come from the
 * core build (`@walkeros/core/dev`). Cache caveat: webpack's persistent cache
 * does not know about these files, so after editing one locally run
 * `npm run clear` (or set `DOCUSAURUS_NO_PERSISTENT_CACHE=1`) before `start`
 * or `build`. CI builds cold.
 */

import { readFileSync } from 'fs';
import matter from 'gray-matter';
import { resolvePointer } from '@walkeros/core/dev';
import {
  flowCompleteFeatures,
  isFeatureId,
  type FeatureEntry,
} from '../../../packages/cli/src/examples/flow-complete.manifest';
import {
  findStepExample,
  guideChapterUrl,
} from '../components/snippets/flow-complete';
import { recipeDocs, type DocLink, type RecipeDoc } from './recipe-docs';

interface Options {
  /** Absolute path of flow-complete.json. */
  flowFile: string;
  /** Absolute path of the repository root, where the recipes and their pages live. */
  root: string;
  /** The site's base URL, put before the links a component renders itself. */
  baseUrl?: string;
}

interface File {
  path?: string;
  /** The MDX source; read for the quotes of an attribute and the frontmatter. */
  value?: unknown;
}

type Component =
  | 'FlowSlice'
  | 'FlowExample'
  | 'RecipeFlow'
  | 'RecipeProof'
  | 'RecipeFacts';

const ATTRIBUTES: Record<Component, string[]> = {
  FlowSlice: ['feature', 'recipe', 'part'],
  FlowExample: ['feature'],
  RecipeFlow: ['id'],
  RecipeProof: ['id'],
  RecipeFacts: ['id'],
};

// Nodes this plugin emits. Local shapes rather than `mdast` and
// `mdast-util-mdx-jsx` types, which are transitive dependencies only.

interface TextNode {
  type: 'text' | 'inlineCode';
  value: string;
}

interface LinkNode {
  type: 'link';
  url: string;
  children: TextNode[];
}

type PhrasingNode = TextNode | LinkNode;

interface ParagraphNode {
  type: 'paragraph';
  children: PhrasingNode[];
}

interface ListNode {
  type: 'list';
  ordered: false;
  spread: false;
  children: { type: 'listItem'; spread: false; children: ParagraphNode[] }[];
}

type Estree =
  | { type: 'Literal'; value: string | number | boolean | null; raw: string }
  | { type: 'ArrayExpression'; elements: Estree[] }
  | { type: 'ObjectExpression'; properties: EstreeProperty[] };

interface EstreeProperty {
  type: 'Property';
  kind: 'init';
  key: { type: 'Literal'; value: string; raw: string };
  value: Estree;
  computed: false;
  method: false;
  shorthand: false;
}

interface ExpressionValue {
  type: 'mdxJsxAttributeValueExpression';
  value: string;
  data: {
    estree: {
      type: 'Program';
      sourceType: 'module';
      comments: [];
      body: [{ type: 'ExpressionStatement'; expression: Estree }];
    };
  };
}

interface JsxAttribute {
  type: 'mdxJsxAttribute';
  name: string;
  value: string | ExpressionValue;
}

interface JsxElement {
  type: 'mdxJsxFlowElement';
  name: string;
  attributes: JsxAttribute[];
  children: (JsxElement | PhrasingNode)[];
}

type FlowNode = JsxElement | ParagraphNode | ListNode;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * JSON with collapsed branches: beyond `depth`, and for nested step
 * `examples` (FlowExample renders those), a branch shows as `{ … }`.
 */
export function renderSlice(
  value: unknown,
  depth: number = Infinity,
  indent: string = '',
): string {
  const inner = `${indent}  `;
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    if (depth === 0) return '[ … ]';
    const items = value.map(
      (item) => inner + renderSlice(item, depth - 1, inner),
    );
    return `[\n${items.join(',\n')}\n${indent}]`;
  }
  if (isRecord(value)) {
    const entries = Object.entries(value);
    if (entries.length === 0) return '{}';
    if (depth === 0) return '{ … }';
    const items = entries.map(
      ([key, item]) =>
        `${inner}${JSON.stringify(key)}: ${
          key === 'examples' && isRecord(item)
            ? '{ … }'
            : renderSlice(item, depth - 1, inner)
        }`,
    );
    return `{\n${items.join(',\n')}\n${indent}}`;
  }
  return JSON.stringify(value);
}

/** A JSON value as an estree expression, for a JSX attribute expression. */
export function jsonToEstree(value: unknown): Estree {
  if (Array.isArray(value))
    return { type: 'ArrayExpression', elements: value.map(jsonToEstree) };
  if (isRecord(value))
    return {
      type: 'ObjectExpression',
      properties: Object.entries(value)
        .filter(([, item]) => item !== undefined)
        .map(([key, item]) => ({
          type: 'Property',
          kind: 'init',
          key: { type: 'Literal', value: key, raw: JSON.stringify(key) },
          value: jsonToEstree(item),
          computed: false,
          method: false,
          shorthand: false,
        })),
    };
  if (
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))
  )
    return { type: 'Literal', value, raw: JSON.stringify(value) };
  return { type: 'Literal', value: null, raw: 'null' };
}

function attribute(name: string, value: string): JsxAttribute {
  return { type: 'mdxJsxAttribute', name, value };
}

/** A JSON value as a JSX attribute expression, `name={...}`. */
function expressionAttribute(name: string, value: unknown): JsxAttribute {
  return {
    type: 'mdxJsxAttribute',
    name,
    value: {
      type: 'mdxJsxAttributeValueExpression',
      value: JSON.stringify(value),
      data: {
        estree: {
          type: 'Program',
          sourceType: 'module',
          comments: [],
          body: [
            { type: 'ExpressionStatement', expression: jsonToEstree(value) },
          ],
        },
      },
    },
  };
}

function element(
  name: string,
  attributes: JsxAttribute[],
  children: JsxElement['children'] = [],
): JsxElement {
  return { type: 'mdxJsxFlowElement', name, attributes, children };
}

function text(value: string): TextNode {
  return { type: 'text', value };
}

function inlineCode(value: string): TextNode {
  return { type: 'inlineCode', value };
}

function guideLink(entry: FeatureEntry): LinkNode {
  return {
    type: 'link',
    url: guideChapterUrl(entry.chapter),
    children: [text('Guide chapter '), inlineCode(entry.chapter)],
  };
}

function docLink({ label, href }: DocLink): LinkNode {
  return { type: 'link', url: href, children: [text(label)] };
}

/** Items joined by `, `. */
function joined(items: PhrasingNode[][]): PhrasingNode[] {
  return items.flatMap((item, index) =>
    index === 0 ? item : [text(', '), ...item],
  );
}

function paragraph(children: PhrasingNode[]): ParagraphNode {
  return { type: 'paragraph', children };
}

function figcaption(children: PhrasingNode[]): JsxElement {
  return element('figcaption', [], children);
}

class SnippetError extends Error {}

/** A build failure naming the page and the line. */
export class FlowSnippetsError extends Error {
  constructor(
    readonly file: string,
    readonly line: number | undefined,
    message: string,
  ) {
    super(message);
  }
}

/** The parsed props of one usage: its string attributes and its depth. */
interface Usage {
  component: Component;
  strings: Record<string, string>;
  depth: number;
}

function lineOf(node: Record<string, unknown>): number | undefined {
  const position = node.position;
  if (!isRecord(position) || !isRecord(position.start)) return undefined;
  const line = position.start.line;
  return typeof line === 'number' ? line : undefined;
}

/** The numeric literal of `depth={2}`, or undefined for anything else. */
function numericLiteral(value: Record<string, unknown>): number | undefined {
  if (!isRecord(value.data) || !isRecord(value.data.estree)) return undefined;
  const body = value.data.estree.body;
  if (!Array.isArray(body) || body.length !== 1) return undefined;
  const statement: unknown = body[0];
  if (!isRecord(statement) || statement.type !== 'ExpressionStatement')
    return undefined;
  const expression = statement.expression;
  if (!isRecord(expression) || expression.type !== 'Literal') return undefined;
  return typeof expression.value === 'number' ? expression.value : undefined;
}

/**
 * The source text of an attribute, or undefined when the tree carries no
 * offsets or the file no source.
 */
function rawAttribute(
  attr: Record<string, unknown>,
  source: string | undefined,
): string | undefined {
  const position = attr.position;
  if (source === undefined || !isRecord(position)) return undefined;
  const { start, end } = position;
  if (!isRecord(start) || !isRecord(end)) return undefined;
  if (typeof start.offset !== 'number' || typeof end.offset !== 'number')
    return undefined;
  return source.slice(start.offset, end.offset);
}

function parseUsage(
  component: Component,
  node: Record<string, unknown>,
  source: string | undefined,
): Usage {
  const usage: Usage = { component, strings: {}, depth: Infinity };
  const attributes = Array.isArray(node.attributes) ? node.attributes : [];
  const seen = new Set<unknown>();
  for (const attr of attributes) {
    if (!isRecord(attr) || attr.type !== 'mdxJsxAttribute')
      throw new SnippetError('spread attributes are not supported');
    const name = attr.name;
    if (seen.has(name))
      throw new SnippetError(`duplicate attribute "${String(name)}"`);
    seen.add(name);
    const value: unknown = attr.value;
    if (typeof name === 'string' && ATTRIBUTES[component].includes(name)) {
      // Only the double-quoted form, the one apps/scripts/validate-docs.ts
      // matches: MDX parses 'x' and "x" alike, so check the source text.
      const raw = rawAttribute(attr, source);
      if (
        typeof value !== 'string' ||
        value === '' ||
        (raw !== undefined && !new RegExp(`^${name}="[^"]+"$`).test(raw))
      )
        throw new SnippetError(
          `${name} must be a double-quoted string literal, ${name}="<id>"`,
        );
      usage.strings[name] = value;
    } else if (name === 'depth' && component === 'FlowSlice') {
      const depth =
        isRecord(value) && value.type === 'mdxJsxAttributeValueExpression'
          ? numericLiteral(value)
          : undefined;
      if (depth === undefined || !Number.isInteger(depth) || depth < 0)
        throw new SnippetError(
          'depth must be a non-negative integer literal, depth={1}',
        );
      usage.depth = depth;
    } else {
      throw new SnippetError(`unknown attribute "${String(name)}"`);
    }
  }
  const { feature, recipe, part, id } = usage.strings;
  if (component === 'FlowSlice') {
    const isPart = recipe !== undefined || part !== undefined;
    if (
      feature === undefined
        ? recipe === undefined || part === undefined
        : isPart
    )
      throw new SnippetError(
        'takes feature="<id>", or recipe="<id>" and part="<id>"',
      );
  } else if (component === 'FlowExample' && feature === undefined) {
    throw new SnippetError('missing feature="<id>"');
  } else if (component.startsWith('Recipe') && id === undefined) {
    throw new SnippetError('missing id="<recipe id>"');
  }
  if (Array.isArray(node.children) && node.children.length > 0)
    throw new SnippetError('takes no children');
  return usage;
}

function valueAt(flow: unknown, pointer: string): unknown {
  const value = resolvePointer(flow, pointer);
  if (value === undefined)
    throw new SnippetError(`pointer ${pointer} does not resolve`);
  return value;
}

function sliceFigure(
  label: string,
  code: string,
  caption: PhrasingNode[],
): JsxElement {
  // No height: CodeView sizes a slice to its code and scrolls past its cap.
  return element(
    'figure',
    [attribute('className', 'flow-slice')],
    [
      element('CodeView', [
        attribute('label', label),
        attribute('code', code),
        attribute('language', 'json'),
      ]),
      figcaption(caption),
    ],
  );
}

/** The value at `pointer` in `flow`, captioned with `caption`. */
function sliceNode(
  pointer: string,
  caption: PhrasingNode[],
  flow: unknown,
  depth: number,
): JsxElement | ParagraphNode {
  const value = valueAt(flow, pointer);
  if (!Array.isArray(value) && !isRecord(value))
    return paragraph([
      inlineCode(pointer),
      text(': '),
      inlineCode(JSON.stringify(value)),
      text('. '),
      ...caption,
    ]);
  return sliceFigure(pointer, renderSlice(value, depth), caption);
}

/**
 * The code of a recipe part as the file holds it: its value nested in its
 * keys from below `/flows/<flowName>`, or from the root for a pointer outside
 * that flow, so a reader sees where it sits. `depth` counts from the value. A
 * step's examples are left out, since the proof shows them.
 */
export function partCode(
  flow: unknown,
  flowName: string,
  pointer: string,
  depth: number = Infinity,
): string {
  const value = valueAt(flow, pointer);
  const tokens = pointer
    .slice(1)
    .split('/')
    .map((key) => key.replace(/~1/g, '/').replace(/~0/g, '~'));
  // Keys nest as objects: a list index or an examples record would read wrong.
  tokens.reduce<unknown>((parent, token) => {
    const through = Array.isArray(parent)
      ? 'a list'
      : token === 'examples'
        ? 'examples'
        : undefined;
    if (through)
      throw new SnippetError(
        `part pointer ${pointer} runs through ${through}; point a part at an object key outside them`,
      );
    return isRecord(parent) ? parent[token] : undefined;
  }, flow);
  const keys = pointer.startsWith(`/flows/${flowName}/`)
    ? tokens.slice(2)
    : tokens;
  const shown = isRecord(value)
    ? Object.fromEntries(
        Object.entries(value).filter(([key]) => key !== 'examples'),
      )
    : value;
  const placed = keys.reduceRight<unknown>(
    (inner, key) => ({ [key]: inner }),
    shown,
  );
  return renderSlice(placed, depth + keys.length);
}

function partNode(
  doc: RecipeDoc,
  part: RecipeDoc['parts'][number],
  depth: number,
): JsxElement {
  return sliceFigure(
    'flow.json',
    partCode(doc.recipe.flow, doc.flowName, part.pointer, depth),
    [text(`${part.note} `), ...joined(part.links.map((l) => [docLink(l)]))],
  );
}

function exampleNode(entry: FeatureEntry, flow: unknown): JsxElement {
  const ref = entry.example;
  if (!ref) throw new SnippetError('the feature names no example');
  const found = findStepExample(flow, entry.pointer, ref);
  if (!found)
    throw new SnippetError(`example ${ref.step}.${ref.name} not found`);

  const title = typeof found.title === 'string' ? found.title : ref.name;
  const example: Record<string, unknown> = { title };
  if (typeof found.description === 'string')
    example.description = found.description;
  example.in = found.in;
  if (found.mapping !== undefined) example.mapping = found.mapping;
  example.out = found.out;

  return element(
    'figure',
    [attribute('className', 'flow-example')],
    [
      element('StepExample', [expressionAttribute('example', example)]),
      figcaption([
        text(`${title}: example `),
        inlineCode(ref.name),
        text(' of step '),
        inlineCode(ref.step),
        text('. '),
        guideLink(entry),
      ]),
    ],
  );
}

/** A recipe component inside a figure the export finds by class and recipe. */
function recipeFigure(
  className: string,
  doc: RecipeDoc,
  component: JsxElement,
): JsxElement {
  return element(
    'figure',
    [
      attribute('className', className),
      attribute('data-recipe', doc.recipe.id),
    ],
    [component],
  );
}

function recipeFlow(
  doc: RecipeDoc,
  base: (href: string) => string,
): JsxElement {
  const from = Object.fromEntries(
    doc.needs.map(({ pointer, provider }) => [
      pointer,
      { label: provider.label, href: base(provider.href) },
    ]),
  );
  return recipeFigure(
    'recipe-flow',
    doc,
    element('FlowView', [
      expressionAttribute('flow', doc.recipe.flow),
      attribute('flowName', doc.flowName),
      expressionAttribute(
        'highlight',
        doc.parts.map((part) => part.pointer),
      ),
      expressionAttribute('from', from),
    ]),
  );
}

function recipeProof(doc: RecipeDoc): JsxElement {
  if (!doc.rows.length)
    throw new SnippetError(
      'the recipe file has no step examples, so there is no proof to show',
    );
  return recipeFigure(
    'recipe-proof',
    doc,
    element('FlowProof', [expressionAttribute('rows', doc.rows)]),
  );
}

function list(items: PhrasingNode[][]): ListNode {
  return {
    type: 'list',
    ordered: false,
    spread: false,
    children: items.map((item) => ({
      type: 'listItem',
      spread: false,
      children: [paragraph(item)],
    })),
  };
}

const texts = (items: string[]) => items.map((item) => [text(item)]);

/**
 * What the recipe needs, each with its provider's page, when to use it and
 * when to skip it, and the recipes that build on it.
 */
function recipeFacts(doc: RecipeDoc): FlowNode[] {
  const { meta } = doc.recipe;
  const needs = doc.needs.map(({ what, from, provider }) =>
    'recipe' in from
      ? [
          text(`${what} The recipe `),
          docLink(provider),
          text(' writes one, or use your own.'),
        ]
      : [text(`${what} Set it up as `), docLink(provider), text(' shows.')],
  );
  return [
    ...(needs.length ? [paragraph([text('You need:')]), list(needs)] : []),
    paragraph([text('Use it when:')]),
    list(texts(meta.when)),
    ...(meta.skip.length
      ? [paragraph([text('Skip it when:')]), list(texts(meta.skip))]
      : []),
    ...(doc.usedBy.length
      ? [
          paragraph([
            text('Recipes that build on this one: '),
            ...joined(doc.usedBy.map((page) => [docLink(page)])),
            text('.'),
          ]),
        ]
      : []),
  ];
}

interface Context {
  flow: unknown;
  docs: Map<string, RecipeDoc>;
  base: (href: string) => string;
  /** Each recipe tag the page renders, as `<Tag id="...">`. */
  rendered: string[];
}

function recipeOf(docs: Map<string, RecipeDoc>, id: string): RecipeDoc {
  const doc = docs.get(id);
  if (!doc) throw new SnippetError('unknown recipe id');
  return doc;
}

function replacement(usage: Usage, context: Context): FlowNode[] {
  const { component, strings, depth } = usage;
  if (component.startsWith('Recipe'))
    context.rendered.push(`<${component} id="${strings.id}">`);
  if (component === 'RecipeFlow')
    return [recipeFlow(recipeOf(context.docs, strings.id), context.base)];
  if (component === 'RecipeProof')
    return [recipeProof(recipeOf(context.docs, strings.id))];
  if (component === 'RecipeFacts')
    return recipeFacts(recipeOf(context.docs, strings.id));
  if (strings.recipe !== undefined) {
    const doc = recipeOf(context.docs, strings.recipe);
    const part = doc.parts.find((p) => p.id === strings.part);
    if (!part)
      throw new SnippetError(
        `recipe "${doc.recipe.id}" has no part "${strings.part}"`,
      );
    return [partNode(doc, part, depth)];
  }
  const entry = isFeatureId(strings.feature)
    ? flowCompleteFeatures.find((f) => f.id === strings.feature)
    : undefined;
  if (!entry) throw new SnippetError('unknown flow-complete feature id');
  return [
    component === 'FlowSlice'
      ? sliceNode(
          entry.pointer,
          [text(`${entry.note} `), guideLink(entry)],
          context.flow,
          depth,
        )
      : exampleNode(entry, context.flow),
  ];
}

function isComponent(name: unknown): name is Component {
  return typeof name === 'string' && Object.hasOwn(ATTRIBUTES, name);
}

function describe(node: Record<string, unknown>, component: string): string {
  const attributes = Array.isArray(node.attributes) ? node.attributes : [];
  const named = attributes.flatMap((attr) =>
    isRecord(attr) &&
    typeof attr.name === 'string' &&
    typeof attr.value === 'string'
      ? [` ${attr.name}="${attr.value}"`]
      : [],
  );
  return `<${component}${named.join('')}>`;
}

function walk(node: unknown, context: Context, file: File): void {
  if (!isRecord(node) || !Array.isArray(node.children)) return;
  const source = typeof file.value === 'string' ? file.value : undefined;
  const children: unknown[] = node.children;
  node.children = children.flatMap((child) => {
    if (!isRecord(child)) return [child];
    const component = isComponent(child.name) ? child.name : undefined;
    if (component !== undefined && child.type === 'mdxJsxTextElement')
      fail(
        file,
        lineOf(child),
        describe(child, component),
        'must stand on its own line (inline usage)',
      );
    if (component !== undefined && child.type === 'mdxJsxFlowElement') {
      try {
        return replacement(parseUsage(component, child, source), context);
      } catch (error) {
        if (error instanceof SnippetError)
          fail(file, lineOf(child), describe(child, component), error.message);
        throw error;
      }
    }
    walk(child, context, file);
    return [child];
  });
}

function fail(
  file: File,
  line: number | undefined,
  usage: string,
  reason: string,
): never {
  const path = file.path ?? '<unknown file>';
  throw new FlowSnippetsError(
    path,
    line,
    `flow-snippets: ${path}${line === undefined ? '' : `:${line}`}: ${usage}: ${reason}`,
  );
}

/** The recipe a page under `docs/recipes/` is the page of. */
function recipeOfPage(
  file: File,
  docs: Map<string, RecipeDoc>,
): RecipeDoc | undefined {
  const id = /(?:^|\/)docs\/recipes\/([^/]+)\.mdx$/.exec(file.path ?? '')?.[1];
  return id === undefined ? undefined : docs.get(id);
}

/**
 * A recipe page carries the recipe's question as its title and its summary
 * as its description, the line llms.txt lists.
 */
function checkFrontMatter(file: File, doc: RecipeDoc): void {
  if (typeof file.value !== 'string') return;
  const source = file.value;
  const { data } = matter(source);
  const lineOfKey = (key: string): number => {
    const index = source
      .split('\n')
      .findIndex((line) => line.startsWith(`${key}:`));
    return index === -1 ? 1 : index + 1;
  };
  const checks: [string, string, unknown, string][] = [
    ['id', 'id', data.id ?? doc.recipe.id, doc.recipe.id],
    ['title', 'question', data.title, doc.recipe.meta.question],
    ['description', 'summary', data.description, doc.recipe.meta.summary],
  ];
  for (const [key, field, value, wanted] of checks)
    if (value !== wanted)
      fail(
        file,
        lineOfKey(key),
        `frontmatter ${key}`,
        `must be the recipe's ${field}, ${JSON.stringify(wanted)}`,
      );
}

/**
 * A recipe page renders its facts and its flow once each, and its proof once
 * when the recipe file has step examples: the Markdown twin is written from
 * these tags, so a page without one loses that part of the twin.
 */
function checkRequiredTags(
  file: File,
  doc: RecipeDoc,
  rendered: string[],
): void {
  const { id } = doc.recipe;
  const wanted: [string, number][] = [
    ['RecipeFacts', 1],
    ['RecipeFlow', 1],
    ['RecipeProof', doc.rows.length ? 1 : 0],
  ];
  for (const [component, count] of wanted) {
    const usage = `<${component} id="${id}">`;
    const found = rendered.filter((tag) => tag === usage).length;
    if (found !== count)
      fail(
        file,
        undefined,
        usage,
        `a recipe page holds this tag once; this page holds it ${found} times`,
      );
  }
}

export default function flowSnippets(options: Options) {
  if (!options || typeof options.flowFile !== 'string')
    throw new Error(
      'flow-snippets: option flowFile (path to flow-complete.json) is required',
    );
  if (typeof options.root !== 'string')
    throw new Error(
      'flow-snippets: option root (path to the repository root) is required',
    );
  const flow: unknown = JSON.parse(readFileSync(options.flowFile, 'utf-8'));
  const { docs, problems } = recipeDocs(options.root);
  if (problems.length)
    throw new Error(
      `flow-snippets: the recipes cannot be shown:\n${problems
        .map(({ file, message }) => `  ${file}: ${message}`)
        .join('\n')}`,
    );
  const baseUrl = options.baseUrl ?? '/';
  const base = (href: string): string => `${baseUrl}${href.slice(1)}`;
  return function transformer(tree: unknown, file: File): void {
    const page = recipeOfPage(file, docs);
    if (page) checkFrontMatter(file, page);
    const rendered: string[] = [];
    walk(tree, { flow, docs, base, rendered }, file);
    if (page) checkRequiredTags(file, page, rendered);
  };
}
