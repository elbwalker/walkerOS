import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTheme } from 'storybook/theming';
import tokens from '@walkeros/explorer/design/tokens.css';
import styles from '@walkeros/explorer/styles.css';

// The panel's own layout: the toolbar, and the event log's height with the list
// beside its detail, or above it where the panel is narrow (docked right, a
// phone).
const LAYOUT = `
  .elb-addon-root {
    container: elb-addon / inline-size;
    padding: 12px;
    font-weight: var(--type-product-body-weight);
    text-align: left;
  }
  .elb-addon-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    margin-bottom: 12px;
    padding: 10px 14px;
    color: var(--fg);
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    font-family: var(--type-product-body-family);
  }
  .elb-addon-button {
    padding: 4px 10px;
    font-size: var(--type-product-caption-size);
    line-height: var(--type-product-caption-line-height);
  }
  .elb-addon-highlights {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-left: auto;
  }
  .elb-addon-label {
    margin-right: 2px;
    color: var(--fg-2);
    font-size: var(--type-product-caption-size);
  }
  .elb-addon-log { height: 340px; }
  @container elb-addon (max-width: 639px) {
    .elb-addon-highlights { margin-left: 0; }
    .elb-addon-log { height: 520px; }
  }
`;

/**
 * Renders walkerOS design components in a shadow root: the design's styles stay
 * off Storybook's own UI, and Storybook's off the components. The theme is
 * Storybook's.
 */
export const DesignRoot: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const theme = useTheme();
  const host = useRef<HTMLDivElement>(null);
  const [root, setRoot] = useState<ShadowRoot | null>(null);

  useLayoutEffect(() => {
    const element = host.current;
    if (element)
      setRoot(element.shadowRoot ?? element.attachShadow({ mode: 'open' }));
  }, []);

  return (
    <div ref={host}>
      {root &&
        createPortal(
          <div className="elb-addon-root" data-theme={theme.base}>
            <style>{tokens}</style>
            <style>{styles + LAYOUT}</style>
            {children}
          </div>,
          root,
        )}
    </div>
  );
};
