/**
 * Writes the flow snippets of the Markdown export: captions the flow-complete
 * and recipe-part slices and checks their code blocks name a language, and
 * replaces each recipe figure with its Markdown twin, written from the recipe
 * files rather than from the HTML, since explorer's Box renders only its
 * active tab.
 *
 * website/src/remark/flow-snippets.ts renders FlowSlice and FlowExample as
 * `figure.flow-slice` and `figure.flow-example` holding explorer CodeViews.
 * This plugin wraps each CodeView header label (the pointer or `flow.json`,
 * `Event`, `Out`) in `code`, so it reads as an inline code caption. The fence languages come
 * from explorer's CodeStatic (`language-<lang>` on `pre > code`); a snippet
 * code block without one throws, since explorer's DOM no longer matches and
 * the export would ship fences without a language.
 *
 * RecipeFlow and RecipeProof render as `figure.recipe-flow` and
 * `figure.recipe-proof` with `data-recipe`. The twin of RecipeFlow is the
 * file's unversioned URL, the complete flow as fenced JSON, the parts table
 * with chain placement and the needs table (id, what, pointer, provider);
 * the twin of RecipeProof is the proof table (event, step, outcome) and each
 * example's `in` and `out` as fenced JSON. The page shows a person none of
 * these ids and pointers, so the twin is where an agent finds them.
 *
 * Registered under the LLM export plugin's `content.beforeDefaultRehypePlugins`,
 * which run on the extracted hast before `rehype-remark`. It depends on
 * explorer's DOM: `pre > code` per CodeView and `span.elb-explorer-label`
 * headers. The export plugin only warns when a plugin fails to attach, so
 * every failure here is thrown while a page converts.
 */

import {
  recipeDocs,
  recipeFileUrl,
  type DocLink,
  type RecipeDoc,
} from '../remark/recipe-docs';

interface Options {
  /** Absolute path of the repository root, where the recipes and their pages live. */
  root?: string;
}

interface Element {
  type: 'element';
  tagName: string;
  properties: Record<string, unknown>;
  children: unknown[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isElement(value: unknown): value is Element {
  return (
    isRecord(value) &&
    value.type === 'element' &&
    typeof value.tagName === 'string' &&
    isRecord(value.properties) &&
    Array.isArray(value.children)
  );
}

function hasClass(element: Element, name: string): boolean {
  const className = element.properties.className;
  return Array.isArray(className) && className.includes(name);
}

/** Every element below `node`, in document order. */
function descendants(node: Element): Element[] {
  const found: Element[] = [];
  for (const child of node.children) {
    if (!isElement(child)) continue;
    found.push(child, ...descendants(child));
  }
  return found;
}

function textContent(node: unknown): string {
  if (!isRecord(node)) return '';
  if (node.type === 'text' && typeof node.value === 'string') return node.value;
  return Array.isArray(node.children)
    ? node.children.map(textContent).join('')
    : '';
}

function labelOf(label: Element): Element | undefined {
  return label.children.length === 1 &&
    isElement(label.children[0]) &&
    label.children[0].tagName === 'code'
    ? label.children[0]
    : undefined;
}

/** Whether a `code` element names its language the way rehype-remark reads it. */
function hasLanguage(code: Element): boolean {
  const className = code.properties.className;
  return (
    Array.isArray(className) &&
    className.some(
      (name) => typeof name === 'string' && /^language-./.test(name),
    )
  );
}

function transformFigure(figure: Element): void {
  const inside = descendants(figure);
  const labels = inside.filter(
    (element) =>
      element.tagName === 'span' && hasClass(element, 'elb-explorer-label'),
  );
  const codes = inside
    .filter((element) => element.tagName === 'pre')
    .flatMap((pre) =>
      pre.children.filter(
        (child): child is Element =>
          isElement(child) && child.tagName === 'code',
      ),
    );

  const unnamed = codes.filter((code) => !hasLanguage(code)).length;
  if (codes.length === 0 || unnamed > 0) {
    const name = labels.map(textContent).join(', ') || '(no label)';
    throw new Error(
      `export-flow-snippets: figure "${name}" has ${codes.length} code blocks, ${unnamed} of them without a language-<lang> class`,
    );
  }

  for (const label of labels) {
    if (labelOf(label)) continue;
    label.children = [
      {
        type: 'element',
        tagName: 'code',
        properties: {},
        children: label.children,
      },
    ];
  }
}

function h(
  tagName: string,
  children: unknown[],
  properties: Record<string, unknown> = {},
): Element {
  return { type: 'element', tagName, properties, children };
}

const t = (value: string) => ({ type: 'text', value });
const code = (value: string) => h('code', [t(value)]);
const json = (value: unknown) =>
  h('pre', [
    h('code', [t(JSON.stringify(value, null, 2))], {
      className: ['language-json'],
    }),
  ]);

function table(head: string[], rows: unknown[][][]): Element {
  return h('table', [
    h('thead', [
      h(
        'tr',
        head.map((cell) => h('th', [t(cell)])),
      ),
    ]),
    h(
      'tbody',
      rows.map((row) =>
        h(
          'tr',
          row.map((cell) => h('td', cell)),
        ),
      ),
    ),
  ]);
}

const link = ({ label, href }: DocLink) => h('a', [t(label)], { href });

function flowTwin(doc: RecipeDoc): Element[] {
  const url = recipeFileUrl(doc.recipe.id);
  return [
    h('p', [
      t('The complete flow, also at '),
      h('a', [t(url)], { href: url }),
      t(':'),
    ]),
    json(doc.recipe.flow),
    table(
      ['Part', 'Where', 'Chain placement', 'What it does', 'Read more'],
      doc.parts.map((part) => [
        [code(part.id)],
        [code(part.pointer)],
        part.chain ? [t(part.chain)] : [],
        [t(part.note)],
        part.links.flatMap((page, index) => [
          ...(index ? [t(', ')] : []),
          link(page),
        ]),
      ]),
    ),
    ...(doc.needs.length
      ? [
          table(
            ['Need', 'What', 'Where', 'From'],
            doc.needs.map((need) => [
              [code(need.id)],
              [t(need.what)],
              [code(need.pointer)],
              [link(need.provider)],
            ]),
          ),
        ]
      : []),
  ];
}

function proofTwin(doc: RecipeDoc): Element[] {
  const twin = [
    table(
      ['Event', 'Step', 'Outcome'],
      doc.rows.flatMap((row) =>
        row.cells.map((cell) => [
          [
            t(`${row.title} (`),
            code(row.event.name),
            t(')'),
            ...(row.differsIn ? [t(', differs in '), code(row.differsIn)] : []),
            ...(row.settings
              ? [
                  t(', with its own settings '),
                  code(JSON.stringify(row.settings)),
                ]
              : []),
            ...(row.config
              ? [t(', with its own config '), code(JSON.stringify(row.config))]
              : []),
          ],
          [code(cell.step)],
          [code(cell.status), t(`: ${cell.description}`)],
        ]),
      ),
    ),
  ];
  for (const row of doc.rows) {
    const [first] = row.cells;
    twin.push(
      h('p', [code(row.exampleName), t(`: ${row.title}. The event in:`)]),
      json(first?.example.in),
    );
    if (row.settings)
      twin.push(h('p', [t('Its own settings:')]), json(row.settings));
    if (row.config) twin.push(h('p', [t('Its own config:')]), json(row.config));
    for (const cell of row.cells)
      if (cell.example.out !== undefined)
        twin.push(
          h('p', [t('Out of '), code(cell.step), t(':')]),
          json(cell.example.out),
        );
  }
  return twin;
}

function walk(node: unknown, recipe: (id: unknown) => RecipeDoc): void {
  if (!isRecord(node)) return;
  if (isElement(node) && node.tagName === 'figure') {
    if (hasClass(node, 'flow-slice') || hasClass(node, 'flow-example'))
      return transformFigure(node);
    if (hasClass(node, 'recipe-flow')) {
      node.children = flowTwin(recipe(node.properties.dataRecipe));
      return;
    }
    if (hasClass(node, 'recipe-proof')) {
      node.children = proofTwin(recipe(node.properties.dataRecipe));
      return;
    }
  }
  const children = node.children;
  if (Array.isArray(children))
    for (const child of children) walk(child, recipe);
}

export default function exportFlowSnippets(options?: Options) {
  let docs: Map<string, RecipeDoc> | undefined;
  const recipe = (id: unknown): RecipeDoc => {
    if (!options?.root)
      throw new Error(
        'export-flow-snippets: a recipe figure needs the option root (path to the repository root)',
      );
    if (!docs) {
      const loaded = recipeDocs(options.root);
      if (loaded.problems.length)
        throw new Error(
          `export-flow-snippets: the recipes cannot be shown: ${loaded.problems
            .map(({ file, message }) => `${file}: ${message}`)
            .join('; ')}`,
        );
      docs = loaded.docs;
    }
    const doc = typeof id === 'string' ? docs.get(id) : undefined;
    if (!doc)
      throw new Error(
        `export-flow-snippets: a recipe figure names ${JSON.stringify(id)}, which is no recipe`,
      );
    return doc;
  };
  return function transformer(tree: unknown): void {
    walk(tree, recipe);
  };
}
