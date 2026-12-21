import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkMdx from 'remark-mdx';
import remarkGfm from 'remark-gfm';
import remarkDirective from 'remark-directive';
import remarkFrontmatter from 'remark-frontmatter';
import { VFile } from 'vfile';
import { compile, run } from '@mdx-js/mdx';
import * as jsxRuntime from 'react/jsx-runtime';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRequire } from 'node:module';
import { recipes, resolvePointer } from '@walkeros/core/dev';

const createJiti = createRequire(import.meta.url)('jiti');
const { escapeMarkdownHeadingIds } = createRequire(import.meta.url)(
  '@docusaurus/utils',
);

// Run with tsx: the plugins and the manifest use extensionless imports.
const WEBSITE = new URL('..', import.meta.url).pathname;
const ROOT = join(WEBSITE, '..');
const FIXTURES = join(WEBSITE, 'scripts/fixtures/flow-snippets');
const FLOW_FILE = join(ROOT, 'packages/cli/examples/flow-complete.json');

const { default: flowSnippets, partCode } = await import(
  `${WEBSITE}src/remark/flow-snippets.ts`
);
const { default: exportDropComments } = await import(
  `${WEBSITE}src/rehype/export-drop-comments.ts`
);
const { default: exportFlowSnippets } = await import(
  `${WEBSITE}src/rehype/export-flow-snippets.ts`
);
const { default: normalizeExportLinks } = await import(
  `${WEBSITE}src/remark/normalize-export-links.ts`
);
const { default: prependExportContext } = await import(
  `${WEBSITE}src/remark/prepend-export-context.ts`
);
const { flowCompleteFeatures } = await import(
  `${ROOT}/packages/cli/src/examples/flow-complete.manifest.ts`
);
const { findStepExample, guideChapterUrl } = await import(
  `${WEBSITE}src/components/snippets/flow-complete.ts`
);
const { CodeView: ExplorerCodeView } = await import(
  `${ROOT}/apps/explorer/src/components/molecules/code-view.tsx`
);
const { StepExample: ExplorerStepExample } = await import(
  `${ROOT}/apps/explorer/src/components/molecules/step-example.tsx`
);
const { convertHtmlToMarkdown } = await import(
  `${ROOT}/node_modules/@signalwire/docusaurus-plugin-llms-txt/lib/transformation/html-parser.js`
);
const { proofRows } = await import(
  `${ROOT}/apps/explorer/src/components/molecules/flow-map/fromFlow.ts`
);
const { FlowView } = await import(
  `${ROOT}/apps/explorer/src/components/molecules/flow-view.tsx`
);
const { FlowProof } = await import(
  `${ROOT}/apps/explorer/src/components/molecules/flow-proof.tsx`
);
const { recipeDocs, recipeFileUrl } = await import(
  `${WEBSITE}src/remark/recipe-docs.ts`
);

const FLOW = JSON.parse(readFileSync(FLOW_FILE, 'utf8'));

const KEEP = 'keep-broken-events-from-vendors';
const CONTRACT = 'write-your-tracking-plan-as-a-contract';
const PURCHASES = 'send-purchases-with-items-to-ga4';
function recipe(id) {
  const found = recipes.find((r) => r.id === id);
  assert.ok(found, `unknown recipe ${id}`);
  return found;
}
const recipePage = (id) =>
  readFileSync(join(WEBSITE, `docs/recipes/${id}.mdx`), 'utf8');

function entry(id) {
  const found = flowCompleteFeatures.find((feature) => feature.id === id);
  assert.ok(found, `fixture uses unknown feature ${id}`);
  return found;
}

// Independent oracle: the render() of the deleted FlowSlice.tsx, verbatim.
function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function oracle(value, depth = Infinity, indent = '') {
  const inner = `${indent}  `;
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    if (depth === 0) return '[ … ]';
    const items = value.map((item) => inner + oracle(item, depth - 1, inner));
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
            : oracle(item, depth - 1, inner)
        }`,
    );
    return `{\n${items.join(',\n')}\n${indent}}`;
  }
  return JSON.stringify(value);
}

// Docs pipeline, tree level: MDX parse plus directives (Docusaurus admonitions).
function transform(
  source,
  {
    path = 'docs/fixture.mdx',
    flowFile = FLOW_FILE,
    root = ROOT,
    baseUrl,
  } = {},
) {
  const processor = unified()
    .use(remarkParse)
    .use(remarkFrontmatter)
    .use(remarkMdx)
    .use(remarkGfm)
    .use(remarkDirective)
    .use(flowSnippets, { flowFile, root, baseUrl });
  const file = new VFile({ path, value: source });
  return processor.runSync(processor.parse(file), file);
}

function walk(node, fn, parent) {
  fn(node, parent);
  for (const child of node.children ?? []) walk(child, fn, node);
}
function findAll(tree, predicate) {
  const out = [];
  walk(tree, (node, parent) => {
    if (predicate(node)) out.push({ node, parent });
  });
  return out;
}
const isJsx = (name) => (node) =>
  (node.type === 'mdxJsxFlowElement' || node.type === 'mdxJsxTextElement') &&
  node.name === name;
function attr(node, name) {
  return node.attributes.find((a) => a.name === name);
}
function attrValue(node, name) {
  return attr(node, name)?.value;
}
function mdastText(node) {
  if (node.type === 'text' || node.type === 'inlineCode') return node.value;
  return (node.children ?? []).map(mdastText).join('');
}

function throwsAt(source, line, pattern, options) {
  assert.throws(
    () => transform(source, options),
    (error) => {
      assert.ok(error instanceof Error, 'throws an Error');
      assert.match(error.message, /^flow-snippets: /);
      const name = (options?.path ?? 'docs/fixture.mdx').replace(/\./g, '\\.');
      assert.match(
        error.message,
        new RegExp(`${name}:${line}\\b`),
        `message names file and line ${line}: ${error.message}`,
      );
      assert.match(error.message, pattern);
      return true;
    },
  );
}

describe('docs transform: node shapes', () => {
  test('object slice becomes figure > CodeView + figcaption with the rendered code', () => {
    const tree = transform('<FlowSlice feature="cmp-category-map" />\n');
    const [figure] = findAll(tree, isJsx('figure'));
    assert.ok(figure, 'a figure is emitted');
    assert.equal(figure.node.type, 'mdxJsxFlowElement');
    assert.deepEqual(
      figure.node.attributes.map((a) => [a.name, a.value]),
      [['className', 'flow-slice']],
    );
    const [code, caption] = figure.node.children;
    assert.equal(code.name, 'CodeView');
    const e = entry('cmp-category-map');
    assert.equal(attrValue(code, 'label'), e.pointer);
    assert.equal(attrValue(code, 'language'), 'json');
    assert.equal(
      attrValue(code, 'code'),
      oracle(resolvePointer(FLOW, e.pointer)),
    );
    assert.equal(caption.name, 'figcaption');
    const link = caption.children.find((c) => c.type === 'link');
    assert.equal(link.url, guideChapterUrl(e.chapter));
    assert.equal(mdastText(link), `Guide chapter ${e.chapter}`);
    assert.ok(
      link.children.some(
        (c) => c.type === 'inlineCode' && c.value === e.chapter,
      ),
    );
    assert.ok(mdastText(caption).startsWith(`${e.note} `));
    assert.equal(findAll(tree, isJsx('FlowSlice')).length, 0);
  });

  test('every object slice renders its oracle code and sets no height', () => {
    // CodeView sizes a slice to its code, so no slice pins a height.
    for (const e of flowCompleteFeatures) {
      const value = resolvePointer(FLOW, e.pointer);
      if (!isRecord(value) && !Array.isArray(value)) continue;
      const tree = transform(`<FlowSlice feature="${e.id}" />\n`);
      const [code] = findAll(tree, isJsx('CodeView'));
      assert.equal(attr(code.node, 'height'), undefined, e.id);
      assert.equal(attrValue(code.node, 'code'), oracle(value), e.id);
    }
  });

  test('depth={1} collapses nested branches like the old render', () => {
    const e = entry('step-examples');
    const tree = transform('<FlowSlice feature="step-examples" depth={1} />\n');
    const [code] = findAll(tree, isJsx('CodeView'));
    assert.equal(
      attrValue(code.node, 'code'),
      oracle(resolvePointer(FLOW, e.pointer), 1),
    );
    assert.match(attrValue(code.node, 'code'), /\{ … \}/);
  });

  test('depth={0} is allowed and collapses the root', () => {
    const tree = transform(
      '<FlowSlice feature="cmp-category-map" depth={0} />\n',
    );
    const [code] = findAll(tree, isJsx('CodeView'));
    assert.equal(attrValue(code.node, 'code'), '{ … }');
  });

  test('an array slice renders as a figure too', () => {
    const e = entry('express-paths');
    const value = resolvePointer(FLOW, e.pointer);
    assert.ok(Array.isArray(value), 'fixture assumption: array');
    const tree = transform('<FlowSlice feature="express-paths" />\n');
    const [code] = findAll(tree, isJsx('CodeView'));
    assert.equal(attrValue(code.node, 'code'), oracle(value));
  });

  for (const id of ['cache-ttl', 'browser-pageview', 'platform']) {
    test(`scalar slice ${id} becomes a plain paragraph, no JSX`, () => {
      const e = entry(id);
      const value = resolvePointer(FLOW, e.pointer);
      const tree = transform(`<FlowSlice feature="${id}" />\n`);
      assert.equal(tree.children.length, 1);
      const [paragraph] = tree.children;
      assert.equal(paragraph.type, 'paragraph');
      const [pointer, colon, json] = paragraph.children;
      assert.deepEqual(
        [pointer.type, pointer.value],
        ['inlineCode', e.pointer],
      );
      assert.equal(colon.value, ': ');
      assert.deepEqual(
        [json.type, json.value],
        ['inlineCode', JSON.stringify(value)],
      );
      assert.equal(
        findAll(tree, (n) => n.type?.startsWith('mdxJsx')).length,
        0,
      );
      const link = paragraph.children.find((c) => c.type === 'link');
      assert.equal(link.url, guideChapterUrl(e.chapter));
      assert.ok(mdastText(paragraph).includes(e.note));
    });
  }

  test('RFC 6901: ~1 in a real pointer (@walkeros/collector) resolves', () => {
    const e = entry('package-version');
    assert.match(e.pointer, /~1/);
    const tree = transform('<FlowSlice feature="package-version" />\n');
    const [paragraph] = tree.children;
    assert.equal(
      paragraph.children[0].value,
      e.pointer,
      'caption keeps the escaped pointer',
    );
    assert.equal(
      paragraph.children[2].value,
      JSON.stringify(
        FLOW.flows.server.config.bundle.packages['@walkeros/collector'].version,
      ),
    );
  });

  test('RFC 6901: a literal "~1" key must not satisfy the pointer', () => {
    const e = entry('package-version');
    const flow = structuredClone(FLOW);
    const packages = flow.flows.server.config.bundle.packages;
    packages['@walkeros~1collector'] = packages['@walkeros/collector'];
    delete packages['@walkeros/collector'];
    const flowFile = flowFileOf('tilde-literal', flow);
    throwsAt(
      '\n<FlowSlice feature="package-version" />\n',
      2,
      /does not resolve/,
      {
        flowFile,
      },
    );
    assert.ok(e);
  });

  test('FlowExample emits figure > StepExample with an estree-backed example prop', () => {
    const e = entry('ga4-purchase');
    const expected = findStepExample(FLOW, e.pointer, e.example);
    const tree = transform('<FlowExample feature="ga4-purchase" />\n');
    const [figure] = findAll(tree, isJsx('figure'));
    assert.deepEqual(
      figure.node.attributes.map((a) => [a.name, a.value]),
      [['className', 'flow-example']],
    );
    const [step] = findAll(tree, isJsx('StepExample'));
    const example = attr(step.node, 'example');
    assert.equal(example.value.type, 'mdxJsxAttributeValueExpression');
    const estree = example.value.data?.estree;
    assert.ok(estree, 'data.estree present');
    assert.equal(estree.body[0].expression.type, 'ObjectExpression');
    assert.deepEqual(JSON.parse(example.value.value), {
      title: expected.title,
      ...(typeof expected.description === 'string'
        ? { description: expected.description }
        : {}),
      in: expected.in,
      mapping: expected.mapping,
      out: expected.out,
    });
    const caption = figure.node.children.find((c) => c.name === 'figcaption');
    const text = mdastText(caption);
    assert.ok(
      text.startsWith(
        `${expected.title}: example ${e.example.name} of step ${e.example.step}. `,
      ),
      text,
    );
    assert.equal(
      caption.children.find((c) => c.type === 'link').url,
      guideChapterUrl(e.chapter),
    );
  });

  test('FlowExample whose example has no out: key omitted', () => {
    const e = entry('ga4-purchase');
    const flow = structuredClone(FLOW);
    delete findStepExample(flow, e.pointer, e.example).out;
    const flowFile = flowFileOf('no-out', flow);
    const tree = transform('<FlowExample feature="ga4-purchase" />\n', {
      flowFile,
    });
    const [step] = findAll(tree, isJsx('StepExample'));
    const parsed = JSON.parse(attr(step.node, 'example').value.value);
    assert.equal('out' in parsed, false);
  });

  test('several tags on one page are all replaced, in order', () => {
    const tree = transform(readFileSync(join(FIXTURES, 'many.mdx'), 'utf8'));
    assert.equal(findAll(tree, isJsx('FlowSlice')).length, 0);
    assert.equal(findAll(tree, isJsx('FlowExample')).length, 0);
    const labels = findAll(tree, isJsx('CodeView')).map((c) =>
      attrValue(c.node, 'label'),
    );
    assert.deepEqual(labels, [
      entry('cmp-category-map').pointer,
      entry('flow-sources').pointer,
      entry('express-paths').pointer,
    ]);
    assert.equal(findAll(tree, isJsx('StepExample')).length, 2);
  });

  test('tags inside a list item, an admonition and a JSX container are replaced', () => {
    const tree = transform(readFileSync(join(FIXTURES, 'nested.mdx'), 'utf8'));
    assert.equal(findAll(tree, isJsx('FlowSlice')).length, 0);
    assert.equal(findAll(tree, isJsx('FlowExample')).length, 0);
    const figures = findAll(tree, isJsx('figure'));
    assert.deepEqual(
      figures.map((f) => f.parent.type + ':' + (f.parent.name ?? '')),
      ['listItem:', 'containerDirective:note', 'mdxJsxFlowElement:TabItem'],
    );
  });
});

describe('docs transform: failures name file and line', () => {
  test('unknown id', () =>
    throwsAt(
      '# Page\n\n<FlowSlice feature="no-such-feature" />\n',
      3,
      /no-such-feature/,
    ));
  test('unknown id in FlowExample', () =>
    throwsAt('\n\n\n<FlowExample feature="nope" />\n', 4, /FlowExample.*nope/));
  test('pointer that does not resolve', () => {
    const flowFile = flowFileOf('empty', { version: 4, flows: {} });
    throwsAt(
      '<FlowSlice feature="cmp-category-map" />\n',
      1,
      /does not resolve/,
      { flowFile },
    );
  });
  test('example that does not resolve', () => {
    const flowFile = flowFileOf('empty', { version: 4, flows: {} });
    throwsAt(
      'text\n\n<FlowExample feature="ga4-purchase" />\n',
      3,
      /not found|does not resolve/,
      { flowFile },
    );
  });
  test('FlowExample on a feature with no example', () =>
    throwsAt(
      '<FlowExample feature="schema-url" />\n',
      1,
      /schema-url.*no example|no example/,
    ));
  test('missing feature', () => throwsAt('<FlowSlice />\n', 1, /feature/));
  test('single-quoted feature (only double quotes match the drift gate)', () =>
    throwsAt("text\n\n<FlowSlice feature='cmp-category-map' />\n", 3, /quot/));
  test('single-quoted feature on FlowExample', () =>
    throwsAt("<FlowExample feature='ga4-purchase' />\n", 1, /quot/));
  test('empty feature', () =>
    throwsAt('<FlowSlice feature="" />\n', 1, /feature/));
  test('boolean feature attribute', () =>
    throwsAt('<FlowSlice feature />\n', 1, /feature/));
  test('expression feature', () =>
    throwsAt('<FlowSlice feature={"cmp-category-map"} />\n', 1, /feature/));
  test('string depth', () =>
    throwsAt(
      '<FlowSlice feature="cmp-category-map" depth="1" />\n',
      1,
      /depth/,
    ));
  test('negative depth', () =>
    throwsAt(
      '<FlowSlice feature="cmp-category-map" depth={-1} />\n',
      1,
      /depth/,
    ));
  test('fractional depth', () =>
    throwsAt(
      '<FlowSlice feature="cmp-category-map" depth={1.5} />\n',
      1,
      /depth/,
    ));
  test('identifier depth', () =>
    throwsAt(
      '<FlowSlice feature="cmp-category-map" depth={x} />\n',
      1,
      /depth/,
    ));
  test('depth on FlowExample', () =>
    throwsAt('<FlowExample feature="ga4-purchase" depth={1} />\n', 1, /depth/));
  test('unknown attribute', () =>
    throwsAt(
      '<FlowSlice feature="cmp-category-map" title="x" />\n',
      1,
      /title/,
    ));
  test('spread attribute', () =>
    throwsAt(
      '<FlowSlice feature="cmp-category-map" {...props} />\n',
      1,
      /spread/,
    ));
  test('duplicate feature attribute', () =>
    throwsAt(
      '<FlowSlice feature="cmp-category-map" feature="flow-sources" />\n',
      1,
      /feature|duplicate/,
    ));
  test('children', () =>
    throwsAt(
      '<FlowSlice feature="cmp-category-map">\n  x\n</FlowSlice>\n',
      1,
      /children/,
    ));
  test('inline usage', () =>
    throwsAt(
      'Some text\nsee <FlowSlice feature="cmp-category-map" /> here\n',
      2,
      /inline|FlowSlice/,
    ));
  test('inline FlowExample', () =>
    throwsAt('A <FlowExample feature="ga4-purchase" /> b\n', 1, /FlowExample/));
  test('missing flowFile option throws at attach', () => {
    assert.throws(() =>
      unified()
        .use(remarkParse)
        .use(remarkMdx)
        .use(flowSnippets, {})
        .runSync(unified().use(remarkParse).use(remarkMdx).parse('x')),
    );
  });
});

// Synthetic flow files live in a temp dir, derived from the real file, so they never go stale.
const TMP = mkdtempSync(join(tmpdir(), 'flow-snippets-'));
function flowFileOf(name, flow) {
  const path = join(TMP, `${name}.json`);
  writeFileSync(path, JSON.stringify(flow));
  return path;
}

// The real explorer CodeView, so the export sees its SSR DOM (header label,
// `pre > code` with the language class); asserts the props arrived.
function CodeView(props) {
  const { label, code, language } = props;
  assert.equal(typeof code, 'string', `CodeView ${label}: code is a string`);
  assert.equal(typeof language, 'string');
  return React.createElement(ExplorerCodeView, props);
}

// The real explorer StepExample (Out formatted by core's formatOut); asserts
// the prop arrived.
function StepExample(props) {
  const { example } = props;
  assert.ok(
    isRecord(example),
    'StepExample.example is an object, not undefined',
  );
  assert.ok('in' in example, 'example.in present');
  return React.createElement(ExplorerStepExample, props);
}

let lastProps = [];
async function compileAndRender(source) {
  const compiled = await compile(
    new VFile({ path: 'docs/fixture.mdx', value: source }),
    {
      outputFormat: 'function-body',
      remarkPlugins: [
        remarkGfm,
        remarkDirective,
        [flowSnippets, { flowFile: FLOW_FILE, root: ROOT }],
      ],
    },
  );
  const code = String(compiled);
  const { default: Content } = await run(code, {
    ...jsxRuntime,
    baseUrl: import.meta.url,
  });
  lastProps = [];
  const Spy = (props) => {
    lastProps.push(props.example);
    return StepExample(props);
  };
  const html = renderToStaticMarkup(
    React.createElement(Content, {
      components: { CodeView, StepExample: Spy, FlowView, FlowProof },
    }),
  );
  return { code, html };
}

const PAGE = readFileSync(join(FIXTURES, 'many.mdx'), 'utf8');

describe('docs transform: real @mdx-js/mdx compile', () => {
  test('compiles to CodeView and StepExample, no FlowSlice/FlowExample reference', async () => {
    const { code } = await compileAndRender(PAGE);
    assert.match(code, /CodeView/);
    assert.match(code, /StepExample/);
    assert.match(code, /example: \{/);
    assert.doesNotMatch(code, /FlowSlice|FlowExample/);
    assert.doesNotMatch(
      code,
      /_missingMdxReference\("(FlowSlice|FlowExample)"/,
    );
  });

  test('FlowExample example prop arrives defined and equal to the step example', async () => {
    await compileAndRender(PAGE);
    assert.equal(lastProps.length, 2);
    const e = entry('ga4-purchase');
    const expected = findStepExample(FLOW, e.pointer, e.example);
    assert.deepEqual(lastProps[0].in, expected.in);
    assert.deepEqual(lastProps[0].mapping, expected.mapping);
    assert.deepEqual(lastProps[0].out, expected.out);
    assert.equal(lastProps[0].title, expected.title);
  });

  test('null, quotes, backslashes, </script>, unicode, numbers survive jsonToEstree', async () => {
    const e = entry('ga4-purchase');
    const flow = structuredClone(FLOW);
    const example = findStepExample(flow, e.pointer, e.example);
    const weird = {
      a: null,
      'b"c': 'x\\y</script>${1}`',
      'd-e': [1, -2.5, 0, 1e21, true, false, null, {}, [], ''],
      __proto__x: { nested: { deep: ['\u2028', 'ü', '{ … }'] } },
    };
    example.in = weird;
    const flowFile = flowFileOf('weird', flow);
    const compiled = await compile(`<FlowExample feature="${e.id}" />\n`, {
      outputFormat: 'function-body',
      remarkPlugins: [[flowSnippets, { flowFile, root: ROOT }]],
    });
    const { default: Content } = await run(String(compiled), {
      ...jsxRuntime,
      baseUrl: import.meta.url,
    });
    let seen;
    renderToStaticMarkup(
      React.createElement(Content, {
        components: {
          CodeView,
          StepExample: (p) => {
            seen = p.example;
            return null;
          },
        },
      }),
    );
    assert.deepEqual(seen.in, weird);
  });

  test('every real example reaches StepExample intact', async () => {
    // Every real example round-trips through compile + run unchanged.
    for (const e of flowCompleteFeatures.filter((f) => f.example)) {
      const expected = findStepExample(FLOW, e.pointer, e.example);
      await compileAndRender(`<FlowExample feature="${e.id}" />\n`);
      assert.equal(lastProps.length, 1, e.id);
      assert.deepEqual(lastProps[0].in, expected.in, e.id);
      assert.deepEqual(lastProps[0].mapping, expected.mapping, e.id);
      assert.deepEqual(lastProps[0].out, expected.out, e.id);
    }
  });
});

function toMarkdown(bodyHtml) {
  const html = `<html><head><title>T</title></head><body><main><article><div class="theme-doc-markdown markdown">${bodyHtml}</div></article></main></body></html>`;
  return convertHtmlToMarkdown(
    html,
    {
      rehypeProcessLinks: false,
      remarkGfm: true,
      beforeDefaultRehypePlugins: [
        exportDropComments,
        [exportFlowSnippets, { root: ROOT }],
      ],
      remarkPlugins: [
        normalizeExportLinks,
        [
          prependExportContext,
          { indexUrl: 'https://www.walkeros.io/llms.txt' },
        ],
      ],
    },
    ['.theme-doc-markdown'],
  ).content;
}

describe('export side: convertHtmlToMarkdown with exportFlowSnippets', () => {
  test('hand fixture in the real SSR shape: json fence, pointer caption, guide link', () => {
    const md = toMarkdown(readFileSync(join(FIXTURES, 'slice.html'), 'utf8'));
    assert.match(md, /`\/flows\/web\/collector\/globals`/);
    assert.match(md, /```json\n\{\n {2}"a": 1\n\}\n```/);
    assert.match(
      md,
      /\[Guide chapter `state-stores`\]\(https:\/\/github\.com\/elbwalker\/walkerOS\/blob\/main\/packages\/cli\/examples\/flow-complete\.md#state-stores/,
    );
    assert.doesNotMatch(md, /Copy to clipboard/);
  });

  test('a Prism fence and a figure that is no flow snippet are untouched', () => {
    const md = toMarkdown(
      '<figure><span class="elb-explorer-label">Label</span><pre><code>plain</code></pre></figure><pre class="prism-code language-ts"><code>let a</code></pre>',
    );
    assert.doesNotMatch(md, /`Label`/);
    assert.doesNotMatch(md, /```json/);
  });

  test('a snippet code block without a language throws', () => {
    const fixture = readFileSync(join(FIXTURES, 'slice.html'), 'utf8').replace(
      '<code class=language-json>',
      '<code>',
    );
    assert.throws(
      () => toMarkdown(fixture),
      /export-flow-snippets: .*without a language/,
    );
  });

  test('a snippet figure without a code block throws', () => {
    assert.throws(
      () =>
        toMarkdown(
          '<figure class="flow-slice"><span class="elb-explorer-label">/a</span></figure>',
        ),
      /export-flow-snippets: figure "\/a" has 0 code blocks/,
    );
  });

  test('end to end: plugin output rendered to HTML, then exported', async () => {
    const { html } = await compileAndRender(PAGE);
    const md = toMarkdown(html);
    const slice = entry('cmp-category-map');
    const tall = entry('flow-sources');
    assert.ok(
      md.includes('`' + slice.pointer + '`'),
      'pointer caption as inline code',
    );
    assert.ok(
      md.includes(
        '```json\n' + oracle(resolvePointer(FLOW, slice.pointer)) + '\n```',
      ),
      'slice json fence with exact code',
    );
    assert.ok(
      md.includes(
        '```json\n' + oracle(resolvePointer(FLOW, tall.pointer)) + '\n```',
      ),
      'tall slice json fence',
    );
    assert.ok(
      md.includes(
        `[Guide chapter \`${slice.chapter}\`](${guideChapterUrl(slice.chapter)})`,
      ),
      'guide link',
    );
    // FlowExample: Event, Mapping, Out captions and fences.
    assert.match(md, /`Event`\n\n```json\n/);
    assert.match(md, /`Mapping`\n\n```json\n/);
    assert.match(md, /`Out`\n\n```javascript\n/);
    const purchase = entry('ga4-purchase');
    assert.ok(
      md.includes(
        `example \`${purchase.example.name}\` of step \`${purchase.example.step}\``,
      ),
    );
    // Nothing left unfenced: every fence carries a language.
    const fences = md.match(/^```.*$/gm) ?? [];
    const openers = fences.filter((_, i) => i % 2 === 0);
    assert.ok(openers.length >= 7, `fences: ${openers.length}`);
    for (const opener of openers)
      assert.notEqual(opener, '```', 'fence without language');
    assert.doesNotMatch(md, /FlowSlice|FlowExample/);
  });

  test('end to end: scalar slice exports as one paragraph', async () => {
    const { html } = await compileAndRender(
      '<FlowSlice feature="package-version" />\n',
    );
    const md = toMarkdown(html);
    const e = entry('package-version');
    assert.ok(md.includes('`' + e.pointer + '`: `'), md);
    assert.doesNotMatch(md, /```/);
  });
});

// Docusaurus builds no page from a partial (a name starting with `_`).
function mdxFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    if (name.startsWith('_')) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...mdxFiles(path));
    else if (name.endsWith('.mdx')) out.push(path);
  }
  return out;
}

const TAG_NAMES = [
  'FlowSlice',
  'FlowExample',
  'RecipeFlow',
  'RecipeProof',
  'RecipeFacts',
];
const TAG = /<(FlowSlice|FlowExample|RecipeFlow|RecipeProof|RecipeFacts)\b/;
const TAGS = new RegExp(TAG.source, 'g');
const SELF_CLOSING_TAGS = new RegExp(`${TAG.source}[^>]*\\/>`, 'g');

describe('real docs', () => {
  test('every page using the tags transforms, leaving no tag', () => {
    const files = mdxFiles(join(WEBSITE, 'docs')).filter((path) =>
      TAG.test(readFileSync(path, 'utf8')),
    );
    assert.ok(files.length >= 10, `pages using the tags: ${files.length}`);
    let tags = 0;
    for (const path of files) {
      const source = readFileSync(path, 'utf8');
      tags += (source.match(TAGS) ?? []).length;
      // Its mdx-loader preprocessor escapes {#id} heading anchors.
      const tree = transform(escapeMarkdownHeadingIds(source), {
        path: relative(WEBSITE, path),
      });
      const left = findAll(tree, (n) =>
        TAG_NAMES.some((name) => isJsx(name)(n)),
      );
      assert.equal(left.length, 0, relative(WEBSITE, path));
      const imports = findAll(
        tree,
        (n) => n.type === 'mdxjsEsm' && /Flow(Slice|Example)/.test(n.value),
      );
      assert.equal(
        imports.length,
        0,
        `${relative(WEBSITE, path)} still imports a snippet component`,
      );
    }
    assert.ok(tags >= 95, `tags seen: ${tags}`);
  });

  test('MDXComponents maps the components the tags become, never a tag', () => {
    const source = readFileSync(
      join(WEBSITE, 'src/theme/MDXComponents.js'),
      'utf8',
    );
    assert.doesNotMatch(
      source,
      /FlowSlice|FlowExample|Recipe(Flow|Proof|Facts)/,
    );
    for (const name of ['CodeView', 'StepExample', 'FlowView', 'FlowProof'])
      assert.match(source, new RegExp(`\\b${name},`), name);
  });

  test('docusaurus.config wires both plugins', () => {
    const source = readFileSync(join(WEBSITE, 'docusaurus.config.ts'), 'utf8');
    assert.match(source, /beforeDefaultRemarkPlugins:[\s\S]*?flowSnippets/);
    assert.match(
      source,
      /beforeDefaultRehypePlugins:[\s\S]*?exportFlowSnippets/,
    );
  });

  // AK 2026-09-25: an export error must fail the build, not drop the .md.
  test('llms-txt plugin options set onRouteError: throw', () => {
    const source = readFileSync(join(WEBSITE, 'docusaurus.config.ts'), 'utf8');
    assert.match(source, /onRouteError:\s*'throw'/);
  });

  test("'throw' makes the plugin's own route-error path throw, naming the route", async (t) => {
    // Load the plugin lib the way Docusaurus does (@docusaurus/utils
    // loadFreshModule: jiti with interopDefault). A plain ESM import resolves
    // @docusaurus/logger's CJS default wrongly and every report() call then
    // throws a TypeError, which would pass this test for the wrong reason.
    const jiti = createJiti(import.meta.url, {
      cache: true,
      requireCache: false,
      interopDefault: true,
    });
    const LIB = `${ROOT}/node_modules/@signalwire/docusaurus-plugin-llms-txt/lib`;
    const { createLogger } = jiti(`${LIB}/logging/index.js`);
    const { ERROR_MESSAGES } = jiti(`${LIB}/constants.js`);
    // The real error exportFlowSnippets raises on a code block without a language.
    const bad = readFileSync(join(FIXTURES, 'slice.html'), 'utf8').replace(
      '<code class=language-json>',
      '<code>',
    );
    let cause;
    try {
      toMarkdown(bad);
    } catch (error) {
      cause = error instanceof Error ? error.message : String(error);
    }
    assert.ok(cause, 'the export plugin throws on the bad fixture');
    // A route no page has: the message is fabricated from a mutated fixture.
    const route = '/docs/fixture-route';
    // Same call as route-processor.js processSingleRoute's catch.
    const message = ERROR_MESSAGES.ROUTE_PROCESSING_FAILED(route, cause);
    assert.throws(
      () => createLogger('llms-txt', 'throw').reportRouteError(message),
      (error) => {
        const text = error instanceof Error ? error.message : String(error);
        assert.ok(text.includes(route), text);
        assert.match(text, /Route Error: /);
        assert.match(text, /export-flow-snippets/);
        return true;
      },
    );
    // Contrast: 'warn' reports instead of throwing. Captured, so the fixture
    // message never reaches the run log looking like a real route failure.
    const warn = t.mock.method(console, 'warn', () => {});
    assert.doesNotThrow(() =>
      createLogger('llms-txt', 'warn').reportRouteError(message),
    );
    assert.equal(warn.mock.callCount(), 1);
    assert.ok(String(warn.mock.calls[0].arguments[0]).includes(route));
  });

  test('every real page exports its snippets with a language on every fence', async () => {
    const files = mdxFiles(join(WEBSITE, 'docs')).filter((path) =>
      TAG.test(readFileSync(path, 'utf8')),
    );
    // Renders with the real explorer components.
    for (const path of files) {
      const source = readFileSync(path, 'utf8');
      const tags = source.match(SELF_CLOSING_TAGS) ?? [];
      assert.equal(
        tags.length,
        (source.match(TAGS) ?? []).length,
        `${relative(WEBSITE, path)}: every tag is a single self-closing tag`,
      );
      const { html } = await compileAndRender(`${tags.join('\n\n')}\n`);
      const md = toMarkdown(html);
      const openers = (md.match(/^```.*$/gm) ?? []).filter(
        (_, i) => i % 2 === 0,
      );
      for (const opener of openers)
        assert.notEqual(
          opener,
          '```',
          `${relative(WEBSITE, path)}: fence without language`,
        );
    }
  });
});

// Loaded inside each test: a failing import in a describe body is not counted
// as a failed test by node:test, so it must surface per test instead.
async function llms() {
  const mod = await import(`${ROOT}/apps/scripts/validate-llms.ts`);
  return typeof mod.findFlowSnippetExportIssues === 'function'
    ? mod
    : mod.default;
}

describe('validate-llms: snippet pages keep a json export', () => {
  const FENCE = '```json\n{}\n```\n';
  const run = async (mdx, exported) =>
    (await llms()).findFlowSnippetExportIssues(
      new Map([['a/page', mdx]]),
      () => exported,
      FLOW,
    );

  test('an object slice page with a json fence passes', async () => {
    assert.deepEqual(
      await run('<FlowSlice feature="cmp-category-map" />', `x\n${FENCE}`),
      [],
    );
  });
  test('a partial page (a name starting with an underscore) needs no export', async () => {
    assert.deepEqual(
      await (
        await llms()
      ).findFlowSnippetExportIssues(
        new Map([['recipes/_template', '<FlowSlice recipe="x" part="y" />']]),
        () => undefined,
        FLOW,
      ),
      [],
    );
  });
  test('a missing export is reported', async () => {
    const issues = await run(
      '<FlowSlice feature="cmp-category-map" />',
      undefined,
    );
    assert.equal(issues.length, 1);
    assert.match(issues[0].message, /no \.md export/);
  });
  test('an export without a json fence is reported', async () => {
    const issues = await run(
      '<FlowExample feature="ga4-purchase" />',
      '```\n{}\n```\n',
    );
    assert.ok(issues.some((i) => /json fence/.test(i.message)));
  });
  test('an unresolved tag left in the export is reported', async () => {
    const issues = await run(
      '<FlowSlice feature="cmp-category-map" />',
      `${FENCE}<FlowSlice feature="x" />`,
    );
    assert.ok(issues.some((i) => /unresolved/.test(i.message)));
  });
  test('a page with only scalar slices needs no fence; pages without tags are ignored', async () => {
    const { needsJsonFence } = await llms();
    assert.equal(
      needsJsonFence('<FlowSlice feature="cache-ttl" />', FLOW),
      false,
    );
    assert.equal(
      needsJsonFence('<FlowSlice feature="express-paths" />', FLOW),
      true,
    );
    assert.deepEqual(await run('# no snippets', undefined), []);
  });
});

const jsonProp = (node, name) => JSON.parse(attr(node, name).value.value);
const pageUrl = (id) => `/docs/recipes/${id}`;

describe('recipe tags', () => {
  test('RecipeFlow becomes figure.recipe-flow > FlowView with the file, its parts to highlight and its needed steps', () => {
    const tree = transform(`<RecipeFlow id="${KEEP}" />\n`);
    const [figure] = findAll(tree, isJsx('figure'));
    assert.deepEqual(
      figure.node.attributes.map((a) => [a.name, a.value]),
      [
        ['className', 'recipe-flow'],
        ['data-recipe', KEEP],
      ],
    );
    const [view] = figure.node.children;
    assert.equal(view.name, 'FlowView');
    assert.deepEqual(jsonProp(view, 'flow'), recipe(KEEP).flow);
    assert.equal(attrValue(view, 'flowName'), 'server');
    assert.deepEqual(
      jsonProp(view, 'highlight'),
      recipe(KEEP).meta.parts.map((part) => part.pointer),
    );
    assert.equal(attr(view, 'parts'), undefined);
    assert.deepEqual(jsonProp(view, 'from'), {
      '/contract/default': {
        label: 'Tracking plan as a contract',
        href: pageUrl(CONTRACT),
      },
      '/flows/server/destinations/ga4': {
        label: 'GA4 purchases with items',
        href: pageUrl(PURCHASES),
      },
      '/flows/server/destinations/warehouse': {
        label: 'Google BigQuery',
        href: '/docs/destinations/server/gcp',
      },
    });
  });

  test('component links carry the site base URL', () => {
    const tree = transform(`<RecipeFlow id="${KEEP}" />\n`, {
      baseUrl: '/preview/pr-1/',
    });
    const [view] = findAll(tree, isJsx('FlowView'));
    const hrefs = Object.values(jsonProp(view.node, 'from')).map((p) => p.href);
    assert.equal(hrefs.length, 3);
    for (const href of hrefs) assert.match(href, /^\/preview\/pr-1\/docs\//);
  });

  test('RecipeProof becomes figure.recipe-proof > FlowProof with the rows of the flow', () => {
    const tree = transform(`<RecipeProof id="${KEEP}" />\n`);
    const [figure] = findAll(tree, isJsx('figure'));
    assert.deepEqual(
      figure.node.attributes.map((a) => [a.name, a.value]),
      [
        ['className', 'recipe-proof'],
        ['data-recipe', KEEP],
      ],
    );
    const [proof] = figure.node.children;
    assert.equal(proof.name, 'FlowProof');
    assert.deepEqual(
      jsonProp(proof, 'rows'),
      proofRows(recipe(KEEP).flow, 'server'),
    );
  });

  test('RecipeFacts becomes what the recipe needs with its providers, then the when and skip lists', () => {
    const { meta } = recipe(KEEP);
    const tree = transform(`<RecipeFacts id="${KEEP}" />\n`);
    assert.deepEqual(tree.children.map(mdastText), [
      'You need:',
      [
        `${meta.needs[0].what} The recipe Tracking plan as a contract writes one, or use your own.`,
        `${meta.needs[1].what} The recipe GA4 purchases with items writes one, or use your own.`,
        `${meta.needs[2].what} Set it up as Google BigQuery shows.`,
      ].join(''),
      'Use it when:',
      meta.when.join(''),
      'Skip it when:',
      meta.skip.join(''),
    ]);
    assert.deepEqual(
      findAll(tree.children[1], (n) => n.type === 'link').map(
        (l) => l.node.url,
      ),
      [pageUrl(CONTRACT), pageUrl(PURCHASES), '/docs/destinations/server/gcp'],
    );
  });

  test('a recipe that others need names them, and needs nothing itself', () => {
    const tree = transform(`<RecipeFacts id="${CONTRACT}" />\n`);
    const last = tree.children.at(-1);
    assert.equal(tree.children[0].children[0].value, 'Use it when:');
    assert.equal(
      mdastText(last),
      'Recipes that build on this one: GA4 purchases with items, Keep broken events from vendors.',
    );
    assert.deepEqual(
      findAll(last, (n) => n.type === 'link').map((l) => l.node.url),
      [pageUrl(PURCHASES), pageUrl(KEEP)],
    );
  });

  test('FlowSlice with recipe and part shows the part nested in its keys, labelled flow.json, captioned with the part note and its owner pages', () => {
    const { flow, meta } = recipe(KEEP);
    const part = meta.parts.find((p) => p.id === 'vendor-stop');
    const tree = transform(
      `<FlowSlice recipe="${KEEP}" part="vendor-stop" />\n`,
    );
    const [figure] = findAll(tree, isJsx('figure'));
    const [code, caption] = figure.node.children;
    assert.equal(attrValue(code, 'label'), 'flow.json');
    assert.equal(
      attrValue(code, 'code'),
      oracle({
        destinations: {
          ga4: { before: resolvePointer(flow, part.pointer) },
        },
      }),
    );
    assert.ok(mdastText(caption).startsWith(`${part.note} `));
    assert.deepEqual(
      caption.children.filter((c) => c.type === 'link').map((l) => l.url),
      ['/docs/getting-started/flow/routing#dropping-an-event-with-stop'],
    );
  });

  test('a recipe part outside the flow nests from the root, and depth counts from the part', () => {
    const { flow } = recipe(CONTRACT);
    const tree = transform(
      `<FlowSlice recipe="${CONTRACT}" part="rule" depth={1} />\n`,
    );
    const [code] = findAll(tree, isJsx('CodeView'));
    assert.equal(
      attrValue(code.node, 'code'),
      oracle({ contract: { default: flow.contract.default } }, 3),
    );
  });

  test('a scalar part is nested the same way', () => {
    assert.equal(
      partCode(recipe(KEEP).flow, 'server', '/flows/server/config/platform'),
      oracle({ config: { platform: 'server' } }),
    );
  });

  test('a step part leaves out its examples, which the proof shows', () => {
    const { flow } = recipe(KEEP);
    const pointer = '/flows/server/transformers/validate';
    const { examples, ...step } = resolvePointer(flow, pointer);
    assert.ok(examples, 'the step has examples');
    assert.equal(
      partCode(flow, 'server', pointer),
      oracle({ transformers: { validate: step } }),
    );
  });

  for (const [through, pointer, flow] of [
    [
      'a list',
      '/flows/server/collector/next/0',
      { flows: { server: { collector: { next: ['validate'] } } } },
    ],
    [
      'examples',
      '/flows/server/transformers/v/examples/a',
      { flows: { server: { transformers: { v: { examples: { a: {} } } } } } },
    ],
  ])
    test(`a part pointer through ${through} fails, since nested code cannot show it`, () =>
      assert.throws(
        () => partCode(flow, 'server', pointer),
        new RegExp(`${pointer}.*runs through ${through}`),
      ));

  for (const [name, source, line, pattern] of [
    [
      'unknown recipe id',
      '\n<RecipeFlow id="no-such-recipe" />\n',
      2,
      /no-such-recipe.*unknown recipe/,
    ],
    [
      'unknown part id',
      `text\n\n<FlowSlice recipe="${KEEP}" part="no-such-part" />\n`,
      3,
      /no part "no-such-part"/,
    ],
    [
      'extra attribute',
      `<RecipeProof id="${KEEP}" title="x" />\n`,
      1,
      /unknown attribute "title"/,
    ],
    [
      'feature beside recipe',
      `<FlowSlice feature="cmp-category-map" recipe="${KEEP}" part="vendor-stop" />\n`,
      1,
      /feature="<id>", or recipe="<id>" and part="<id>"/,
    ],
    [
      'part without recipe',
      '<FlowSlice part="vendor-stop" />\n',
      1,
      /feature="<id>", or recipe="<id>" and part="<id>"/,
    ],
    ['single-quoted id', `<RecipeFacts id='${KEEP}' />\n`, 1, /quot/],
    [
      'proof of a recipe without examples',
      `<RecipeProof id="${CONTRACT}" />\n`,
      1,
      /no step examples/,
    ],
    ['inline usage', `See <RecipeFacts id="${KEEP}" /> here\n`, 1, /inline/],
  ])
    test(`fails with file and line: ${name}`, () =>
      throwsAt(source, line, pattern));

  for (const [key, field] of [
    ['id', 'id'],
    ['title', 'question'],
    ['description', 'summary'],
  ])
    test(`a recipe page whose ${key} is not the recipe's ${field} fails at that line`, () => {
      const page = recipePage(KEEP);
      const lines = page.split('\n');
      const index = lines.findIndex((l) => l.startsWith(`${key}:`));
      assert.ok(index > 0, `the page has a ${key}`);
      lines[index] = `${key}: Something else`;
      const source = escapeMarkdownHeadingIds(lines.join('\n'));
      throwsAt(source, index + 1, new RegExp(`must be the recipe's ${field}`), {
        path: `docs/recipes/${KEEP}.mdx`,
      });
    });

  for (const [id, tag] of [
    [KEEP, 'RecipeFacts'],
    [KEEP, 'RecipeFlow'],
    [KEEP, 'RecipeProof'],
    [CONTRACT, 'RecipeFlow'],
  ])
    test(`a recipe page without its <${tag}> fails, naming the page and the tag (${id})`, () => {
      const page = escapeMarkdownHeadingIds(recipePage(id));
      const usage = `<${tag} id="${id}" />`;
      assert.ok(page.includes(usage), `the page holds ${usage}`);
      const path = `docs/recipes/${id}.mdx`;
      assert.throws(
        () => transform(page.replace(usage, ''), { path }),
        (error) => {
          assert.match(error.message, /^flow-snippets: /);
          assert.ok(error.message.includes(path), error.message);
          assert.ok(
            error.message.includes(`<${tag} id="${id}">`),
            error.message,
          );
          assert.match(error.message, /holds this tag once/);
          return true;
        },
      );
    });

  test('a recipe page holding a tag twice fails', () => {
    const page = escapeMarkdownHeadingIds(recipePage(KEEP));
    const usage = `<RecipeFacts id="${KEEP}" />`;
    assert.throws(
      () =>
        transform(page.replace(usage, `${usage}\n\n${usage}`), {
          path: `docs/recipes/${KEEP}.mdx`,
        }),
      /<RecipeFacts id="keep-broken-events-from-vendors">: a recipe page holds this tag once; this page holds it 2 times/,
    );
  });

  test('a recipe without a page fails before any page renders, naming the page', () => {
    const root = mkdtempSync(join(tmpdir(), 'recipe-root-'));
    const { problems } = recipeDocs(root);
    for (const { id } of recipes)
      assert.ok(
        problems.some(
          (p) =>
            p.file === `website/docs/recipes/${id}.mdx` &&
            /has no page/.test(p.message),
        ),
        id,
      );
    assert.throws(
      () => transform('text\n', { root }),
      /flow-snippets: [\s\S]*website\/docs\/recipes\/keep-broken-events-from-vendors\.mdx: recipe keep-broken-events-from-vendors has no page/,
    );
  });

  test('a page among the recipes that is no recipe is a problem', () => {
    const root = mkdtempSync(join(tmpdir(), 'recipe-root-'));
    mkdirSync(join(root, 'website/docs/recipes'), { recursive: true });
    writeFileSync(join(root, 'website/docs/recipes/old-draft.mdx'), '# x\n');
    assert.ok(
      recipeDocs(root).problems.some(
        (p) =>
          p.file === 'website/docs/recipes/old-draft.mdx' &&
          /not a recipe/.test(p.message),
      ),
    );
  });

  test('the shipped recipes have no problem', () => {
    assert.deepEqual(recipeDocs(ROOT).problems, []);
  });
});

// A reader new to walkerOS cannot read ids and pointers: they stay in the
// twin and the recipe files. JSX expressions (flow, highlight, from, rows)
// are data a person never reads; text, code and string attributes count.
const POINTER = /(^|[\s`"'(])\/(flows|contract|variables|definitions)(\/|\b)/;
function idsAndPointers(tree, ids) {
  const read = [];
  walk(tree, (node) => {
    if (node.type === 'text' || node.type === 'inlineCode')
      read.push([node.type, node.value]);
    if (node.type === 'code') read.push(['code', node.value]);
    for (const a of node.attributes ?? [])
      if (a.type === 'mdxJsxAttribute' && typeof a.value === 'string')
        read.push([a.name === 'code' ? 'code' : 'inlineCode', a.value]);
  });
  // In prose only a hyphenated id is surely an id; plan or rule is a word.
  const hyphenated = (value) =>
    value.split(/[^\w-]+/).some((word) => word.includes('-') && ids.has(word));
  return read.filter(
    ([type, value]) =>
      POINTER.test(value) ||
      (type === 'inlineCode' && ids.has(value)) ||
      (type === 'text' && hyphenated(value)),
  );
}

describe('recipe pages: a person reads no id and no pointer', () => {
  test('the check reads code blocks, string attributes, every root pointer and a hyphenated id in text', () => {
    const tree = transform(
      '```json\n{ "rule": "/variables/x" }\n```\n\n<Note title="/contract" />\n\nSee /definitions/a, /contracts and `vendor-stop`.\n\nThe vendor-stop part, a pre-vendor-stop note, the rule.\n',
    );
    assert.deepEqual(
      idsAndPointers(tree, new Set(['vendor-stop', 'rule'])).map(
        ([, value]) => value,
      ),
      [
        '{ "rule": "/variables/x" }',
        '/contract',
        'See /definitions/a, /contracts and ',
        'vendor-stop',
        'The vendor-stop part, a pre-vendor-stop note, the rule.',
      ],
    );
  });

  for (const { id } of recipes)
    test(id, () => {
      const { meta, flow } = recipe(id);
      // A need named like a step of the flow (ga4, warehouse) is that step's
      // name, which the code on the page shows anyway.
      const steps = new Set(
        Object.values(flow.flows).flatMap((steps) =>
          ['sources', 'transformers', 'destinations', 'stores'].flatMap(
            (kind) => Object.keys(steps[kind] ?? {}),
          ),
        ),
      );
      const ids = new Set([
        ...meta.parts.map((part) => part.id),
        ...meta.needs.map((need) => need.id).filter((need) => !steps.has(need)),
      ]);
      const tree = transform(escapeMarkdownHeadingIds(recipePage(id)), {
        path: `docs/recipes/${id}.mdx`,
      });
      assert.deepEqual(idsAndPointers(tree, ids), []);
    });
});

describe('recipe twin: the Markdown export is written from the recipe files', () => {
  const cell = (text) => `\\|\\s*${text}\\s*`;
  const escape = (text) => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

  test('the twin of keep-broken holds the complete flow, its file URL, the parts with their chain placement, the needs with their pointers and providers and every in and out of the proof', async () => {
    const { flow, meta } = recipe(KEEP);
    const tags = recipePage(KEEP).match(SELF_CLOSING_TAGS);
    const { html } = await compileAndRender(`${tags.join('\n\n')}\n`);
    const md = toMarkdown(html);
    // The table cells as read, without the Markdown escapes of `[`, `<` and `*`.
    const read = md.replace(/\\([[\]<>*_])/g, '$1');

    assert.ok(
      md.includes('```json\n' + JSON.stringify(flow, null, 2) + '\n```'),
      'complete flow',
    );
    assert.ok(md.includes(recipeFileUrl(KEEP)), 'file URL');
    for (const part of meta.parts)
      assert.match(
        read,
        new RegExp(
          cell(`\`${part.id}\``) +
            cell(`\`${escape(part.pointer)}\``) +
            cell(part.chain ?? '') +
            cell(escape(part.note)),
        ),
        part.id,
      );
    for (const need of meta.needs)
      assert.match(
        read,
        new RegExp(
          cell(`\`${need.id}\``) +
            cell(escape(need.what)) +
            cell(`\`${escape(need.pointer)}\``) +
            cell('\\[.+?\\]\\(.+?\\)'),
        ),
        need.id,
      );
    for (const row of proofRows(flow, 'server')) {
      for (const { step, status, description, example } of row.cells) {
        assert.match(
          read,
          new RegExp(
            cell(escape(row.title) + '.*') +
              cell(`\`${step}\``) +
              cell(`\`${escape(status)}\`: ${escape(description)}`),
          ),
          `${row.exampleName} at ${step}`,
        );
        for (const value of [example.in, example.out])
          assert.ok(
            md.includes('```json\n' + JSON.stringify(value, null, 2) + '\n```'),
            `${row.exampleName} at ${step}`,
          );
      }
    }
    assert.doesNotMatch(md, /<svg|Canvas/);
  });

  test('the twin of a recipe part is its flow.json caption and the nested code as a json fence', async () => {
    const { flow, meta } = recipe(KEEP);
    const part = meta.parts.find((p) => p.id === 'vendor-stop');
    const { html } = await compileAndRender(
      `<FlowSlice recipe="${KEEP}" part="vendor-stop" />\n`,
    );
    const md = toMarkdown(html);
    assert.ok(
      md.includes(
        '`flow.json`\n\n```json\n' +
          partCode(flow, 'server', part.pointer) +
          '\n```',
      ),
      md,
    );
    assert.ok(md.includes(part.note), 'caption');
  });

  test('a recipe figure naming no shipped recipe throws', () => {
    assert.throws(
      () =>
        toMarkdown('<figure class="recipe-flow" data-recipe="nope"></figure>'),
      /export-flow-snippets: .*nope/,
    );
  });
});
