import React from 'react';
import type { Flow } from '@walkeros/core';
import { Box } from '../atoms/box';
import { CodeView } from './code-view';
import { FlowMap } from './flow-map/FlowMap';
import { flowMapProps, type FlowProvider } from './flow-map/fromFlow';

export interface FlowViewProps {
  flow: Flow.Json;
  /** The flow of the file to draw. */
  flowName: string;
  /** JSON Pointers into the flow file whose steps stand out on the canvas. */
  highlight?: string[];
  /** Needed steps by JSON Pointer, drawn plain as "already in your flow". */
  from?: Record<string, FlowProvider>;
  className?: string;
}

/**
 * FlowView - one flow of a flow file as a canvas or as code. Canvas is the
 * FlowMap `flowMapProps` draws; Code is the complete flow, with copy. A flow
 * without steps shows its code only.
 */
export function FlowView({
  flow,
  flowName,
  highlight,
  from,
  className,
}: FlowViewProps) {
  const map = flowMapProps(flow, flowName, { highlight, from });
  const code = (
    <CodeView
      language="json"
      label="Complete flow"
      code={JSON.stringify(flow, null, 2)}
    />
  );

  return (
    <div className={`elb-explorer elb-flow-view ${className ?? ''}`.trim()}>
      {map.destinations ? (
        <Box
          header="Flow"
          theme="dark"
          className="elb-flow-view-box"
          tabs={[
            {
              id: 'canvas',
              label: 'Canvas',
              content: (
                <div className="elb-flow-view-canvas">
                  <FlowMap {...map} />
                </div>
              ),
            },
            { id: 'code', label: 'Code', content: code },
          ]}
        />
      ) : (
        code
      )}
    </div>
  );
}
