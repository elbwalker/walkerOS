// The JSX runtime of the bundled design components, on the manager's own React:
// Storybook 10 provides React to a panel but not its JSX runtime, and the
// project's runtime clashes with the manager's React. Used through tsup.config.ts.
import { createElement, Fragment } from 'react';
import type { ElementType, Key, ReactNode } from 'react';

interface Props {
  children?: ReactNode;
}

interface StaticProps {
  children: ReactNode[];
}

export { Fragment };

export const jsx = (type: ElementType, props: Props, key?: Key) =>
  createElement(type, { ...props, key });

// Static children go as arguments: as an array React would ask them for keys.
export const jsxs = (
  type: ElementType,
  { children, ...props }: StaticProps,
  key?: Key,
) => createElement(type, { ...props, key }, ...children);
