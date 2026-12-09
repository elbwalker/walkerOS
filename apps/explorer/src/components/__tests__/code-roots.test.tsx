// Stub the Vite virtual module before any import of code.tsx.
jest.mock('virtual:walkeros-core-types', () => '', { virtual: true });

// Server rendering never runs the editors; the roots around them are what
// these tests read.
jest.mock('@monaco-editor/react', () => ({
  Editor: () => null,
  DiffEditor: () => null,
  useMonaco: () => null,
  loader: { config: () => {}, init: () => Promise.resolve() },
}));

import React from 'react';
import { renderToString } from 'react-dom/server';
import { Code } from '../atoms/code';
import { CodeDiff } from '../atoms/code-diff';
import { CodeStatic } from '../atoms/code-static';
import { CodeBox } from '../molecules/code-box';
import { CodeView } from '../molecules/code-view';

function outermost(element: React.ReactElement): Element | null {
  const host = document.createElement('div');
  host.innerHTML = renderToString(element);
  return host.firstElementChild;
}

// Code surfaces are dark in both themes: each component's own root carries
// the theme, so it needs no ancestor to set it.
it.each<[string, React.ReactElement]>([
  ['CodeBox', <CodeBox key="code-box" code="{}" language="json" />],
  ['Code', <Code key="code" code="{}" language="json" />],
  ['CodeDiff', <CodeDiff key="code-diff" original="{}" modified="{}" />],
  ['CodeView', <CodeView key="code-view" code="{}" language="json" />],
  ['CodeStatic', <CodeStatic key="code-static" code="{}" language="json" />],
])('%s renders as a dark island', (_, element) => {
  expect(outermost(element)?.getAttribute('data-theme')).toBe('dark');
});
