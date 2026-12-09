import React, { useState, useCallback } from 'react';
import { Box } from '../atoms/box';
import { CodeStatic } from '../atoms/code-static';
import { CopyButton } from '../atoms/copy-button';
import { useGridHeight } from '../../contexts/GridHeightContext';

/**
 * Tab with code content for CodeView
 */
export interface CodeViewTab {
  id: string;
  label: string;
  code: string;
  language?: string; // Optional, defaults to CodeView's language prop
}

export interface CodeViewProps {
  // Single code mode
  code?: string;
  language?: string;

  // Tabs mode
  tabs?: CodeViewTab[];
  activeTab?: string;
  onTabChange?: (id: string) => void;
  defaultTab?: string;

  // Header
  label?: string;
  header?: string;
  showHeader?: boolean;
  showTrafficLights?: boolean;

  // Actions
  showCopy?: boolean;

  // Layout
  footer?: React.ReactNode;
  height?: string | number;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * CodeView - Read-only code rendered with the same visual chrome as CodeBox.
 *
 * Composes Box + CodeStatic. Use for non-interactive code blocks where Monaco
 * would be overkill but you want visual parity with `<CodeBox disabled>`.
 *
 * @example
 * <CodeView code={snippet} language="typescript" label="Setup" />
 *
 * @example
 * <CodeView
 *   tabs={[
 *     { id: 'js', label: 'JavaScript', code: jsCode, language: 'javascript' },
 *     { id: 'ts', label: 'TypeScript', code: tsCode, language: 'typescript' },
 *   ]}
 *   showTrafficLights
 * />
 */
export function CodeView({
  code,
  language = 'javascript',
  tabs,
  activeTab: controlledActiveTab,
  onTabChange,
  defaultTab,
  label,
  header,
  showHeader = true,
  showTrafficLights = false,
  showCopy = true,
  footer,
  height,
  className,
  style,
}: CodeViewProps) {
  const gridContext = useGridHeight();

  // Track active tab so the copy button copies the right code
  const [currentTabId, setCurrentTabId] = useState(
    controlledActiveTab ?? defaultTab ?? tabs?.[0]?.id ?? '',
  );

  const effectiveTabId = controlledActiveTab ?? currentTabId;

  const handleTabChange = useCallback(
    (tabId: string) => {
      setCurrentTabId(tabId);
      onTabChange?.(tabId);
    },
    [onTabChange],
  );

  const activeTabData = tabs?.find((t) => t.id === effectiveTabId);
  const currentCode = activeTabData?.code ?? code ?? '';
  const currentLanguage = activeTabData?.language ?? language;

  const boxHeader = header ?? label ?? 'Code';

  const actions = showCopy ? (
    <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
      <CopyButton
        className="elb-explorer-btn"
        text={currentCode}
        label="Copy to clipboard"
      />
    </div>
  ) : undefined;

  const boxTabs = tabs?.map((tab) => ({
    id: tab.id,
    label: tab.label,
    content: <CodeStatic code={tab.code} language={tab.language ?? language} />,
  }));

  // Box shows actions only in a header or tab bar, so without either they
  // float over the code's top-right corner instead.
  const floatingActions = !showHeader && !tabs ? actions : undefined;

  // Static code has an intrinsic height, unlike Monaco, so the box sizes to
  // its code up to a cap, unless a height is given or a Grid sizes the row.
  const fitClassName =
    height === undefined && !gridContext ? 'elb-code-view--fit' : '';
  const boxClassName =
    `elb-explorer-box--code ${fitClassName} ${className || ''}`.trim();

  return (
    <Box
      header={boxHeader}
      headerActions={actions}
      showHeader={showHeader}
      tabs={boxTabs}
      defaultTab={defaultTab}
      activeTab={controlledActiveTab}
      onTabChange={handleTabChange}
      showTrafficLights={showTrafficLights}
      footer={footer}
      height={height}
      style={style}
      className={boxClassName}
      theme="dark"
    >
      {!tabs && <CodeStatic code={code ?? ''} language={currentLanguage} />}
      {floatingActions && (
        <div className="elb-code-view-actions">{floatingActions}</div>
      )}
    </Box>
  );
}
