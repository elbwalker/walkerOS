import React, { Fragment } from 'react';
import { isObject, type Flow } from '@walkeros/core';
import { Box } from '../atoms/box';
import { InlineCode } from '../../design/components/atoms/InlineCode';
import { TextLink } from '../../design/components/atoms/TextLink';
import { CodeView } from './code-view';
import { FlowMap } from './flow-map/FlowMap';
import { flowMapProps, type FlowProvider } from './flow-map/fromFlow';

/** One thing a flow file adds, by where it sits in the file. */
export interface FlowViewPart {
  id: string;
  /** JSON Pointer into the flow file. */
  pointer: string;
  note: string;
  /** Where the part goes in a chain that already has entries. */
  chain?: 'first' | 'last';
  /** The pages that explain the part. */
  docs?: { label: string; href: string }[];
}

export interface FlowViewProps {
  flow: Flow.Json;
  /** The flow of the file to draw. */
  flowName: string;
  /** What the file adds: highlighted on the canvas, its own code tab, the table below. */
  parts?: FlowViewPart[];
  /** Needed steps by JSON Pointer, drawn plain with "from <label>". */
  from?: Record<string, FlowProvider>;
  className?: string;
}

const CHAIN = {
  first: 'First in a chain that has entries',
  last: 'Last in a chain that has entries',
};

function valueAt(doc: unknown, pointer: string): unknown {
  return pointer
    .slice(1)
    .split('/')
    .reduce<unknown>(
      (value, key) =>
        isObject(value) || Array.isArray(value)
          ? Reflect.get(value, key.replace(/~1/g, '/').replace(/~0/g, '~'))
          : undefined,
      doc,
    );
}

/** The parts by pointer, a part inside another one shown once, in it. */
function partsCode(flow: Flow.Json, parts: FlowViewPart[]): string {
  const outer = parts.filter(
    (part) =>
      !parts.some((other) => part.pointer.startsWith(`${other.pointer}/`)),
  );
  return JSON.stringify(
    Object.fromEntries(
      outer.map(({ id, pointer }) => {
        const value = valueAt(flow, pointer);
        if (value === undefined)
          throw new Error(`Part "${id}": ${pointer} is not in the flow`);
        // A step's examples are its proof, which FlowProof shows.
        return [
          pointer,
          isObject(value)
            ? Object.fromEntries(
                Object.entries(value).filter(([key]) => key !== 'examples'),
              )
            : value,
        ];
      }),
    ),
    null,
    2,
  );
}

/**
 * FlowView - one flow of a flow file as a canvas or as code, with the parts
 * it adds below. Canvas is the FlowMap `flowMapProps` draws; Code holds
 * "This recipe adds" (the parts) and "Complete flow" (the file), each with
 * copy. A flow without steps shows its code only.
 */
export function FlowView({
  flow,
  flowName,
  parts = [],
  from,
  className,
}: FlowViewProps) {
  const map = flowMapProps(flow, flowName, {
    highlight: parts.map((part) => part.pointer),
    from,
  });
  const code = (
    <CodeView
      language="json"
      tabs={[
        ...(parts.length
          ? [
              {
                id: 'adds',
                label: 'This recipe adds',
                code: partsCode(flow, parts),
              },
            ]
          : []),
        {
          id: 'flow',
          label: 'Complete flow',
          code: JSON.stringify(flow, null, 2),
        },
      ]}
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
      {parts.length > 0 && (
        <div className="elb-flow-view-parts">
          <table className="elb-explorer-table">
            <thead>
              <tr>
                <th scope="col">Part</th>
                <th scope="col">Where</th>
                <th scope="col">What it does</th>
                <th scope="col">Read more</th>
              </tr>
            </thead>
            <tbody>
              {parts.map((part) => (
                <tr key={part.id}>
                  <th scope="row">{part.id}</th>
                  <td>
                    <InlineCode>
                      {part.pointer.split('/').map((key, index) => (
                        <Fragment key={index}>
                          {index > 0 && '/'}
                          <wbr />
                          {key}
                        </Fragment>
                      ))}
                    </InlineCode>
                    {part.chain && (
                      <span className="elb-flow-view-chain">
                        {CHAIN[part.chain]}
                      </span>
                    )}
                  </td>
                  <td>{part.note}</td>
                  <td>
                    {part.docs?.map((doc) => (
                      <TextLink
                        key={doc.href}
                        href={doc.href}
                        className="elb-flow-view-doc"
                      >
                        {doc.label}
                      </TextLink>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
