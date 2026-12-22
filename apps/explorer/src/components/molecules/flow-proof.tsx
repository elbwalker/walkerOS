import React, { Fragment, useState } from 'react';
import { isObject, type Flow } from '@walkeros/core';
import { Icon, type IconName } from '../../design/components/atoms/Icon';
import { InlineCode } from '../../design/components/atoms/InlineCode';
import type { ProofRow } from './flow-map/fromFlow';
import { StepExample } from './step-example';

export interface FlowProofProps {
  /** The rows `proofRows` reads from a flow. */
  rows: ProofRow[];
  className?: string;
}

// A status word with its glyph; any other status is the leaves a transformer changed.
const CUES: Record<string, { icon: IconName; tone: 'pass' | 'stop' }> = {
  sent: { icon: 'check', tone: 'pass' },
  captured: { icon: 'check', tone: 'pass' },
  unchanged: { icon: 'check', tone: 'pass' },
  'not sent': { icon: 'close', tone: 'stop' },
  'not captured': { icon: 'close', tone: 'stop' },
  dropped: { icon: 'close', tone: 'stop' },
};

const entries = (value: unknown) =>
  isObject(value)
    ? Object.entries(value)
        .map(([key, item]) => `${key}: ${JSON.stringify(item)}`)
        .join(', ')
    : JSON.stringify(value);

// The cell above the open example already says what the step did.
const withoutDescription = ({
  description,
  ...example
}: Flow.StepExample): Flow.StepExample => example;

function Status({ status }: { status: string }) {
  const cue = CUES[status];
  return cue ? (
    <span
      className={`elb-flow-proof-status elb-flow-proof-status--${cue.tone}`}
    >
      <Icon name={cue.icon} size={14} />
      {status}
    </span>
  ) : (
    <span className="elb-flow-proof-status">
      <InlineCode>{status}</InlineCode>
    </span>
  );
}

/**
 * FlowProof - a flow's proof, one row per event and one cell per step: what
 * the step did with it and why. A cell opens its example (event in, what
 * came out) below its row; the first row's first cell with an outcome starts
 * open, so the outcome reads without a click.
 */
export function FlowProof({ rows, className }: FlowProofProps) {
  const [open, setOpen] = useState(() => {
    const [row] = rows;
    const cell = row?.cells.find((item) => item.example.out?.length);
    return cell && `${row.exampleName}/${cell.step}`;
  });
  if (!rows.length) return null;
  const steps = [
    ...new Set(rows.flatMap((row) => row.cells.map((cell) => cell.step))),
  ];

  return (
    <div className={`elb-explorer elb-flow-proof ${className ?? ''}`.trim()}>
      <table className="elb-explorer-table">
        <thead>
          <tr>
            <th scope="col">Event</th>
            {steps.map((step) => (
              <th scope="col" key={step}>
                {step}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const opened = row.cells.find(
              (cell) => open === `${row.exampleName}/${cell.step}`,
            );
            return (
              <Fragment key={row.exampleName}>
                <tr>
                  <th scope="row" className="elb-flow-proof-event">
                    <span className="elb-flow-proof-title">{row.title}</span>
                    <InlineCode>{row.event.name}</InlineCode>
                    {row.event.data !== undefined && (
                      <InlineCode>{entries(row.event.data)}</InlineCode>
                    )}
                    {row.event.nested?.map((entity, index) => (
                      <InlineCode key={index}>
                        {isObject(entity)
                          ? `${typeof entity.entity === 'string' ? entity.entity : ''} ${entries(entity.data ?? {})}`.trim()
                          : entries(entity)}
                      </InlineCode>
                    ))}
                    {row.differsIn && (
                      <span className="elb-flow-proof-note">
                        differs in <InlineCode>{row.differsIn}</InlineCode>
                      </span>
                    )}
                    {row.settings && (
                      <span className="elb-flow-proof-note">
                        with settings{' '}
                        <InlineCode>{entries(row.settings)}</InlineCode>
                      </span>
                    )}
                    {row.config && (
                      <span className="elb-flow-proof-note">
                        with config{' '}
                        <InlineCode>{entries(row.config)}</InlineCode>
                      </span>
                    )}
                  </th>
                  {steps.map((step) => {
                    const cell = row.cells.find((item) => item.step === step);
                    const key = `${row.exampleName}/${step}`;
                    return (
                      <td key={step}>
                        {cell && (
                          <button
                            type="button"
                            className="elb-flow-proof-cell"
                            aria-expanded={open === key}
                            onClick={() =>
                              setOpen(open === key ? undefined : key)
                            }
                          >
                            <span className="elb-flow-proof-head">
                              <Status status={cell.status} />
                              <Icon
                                name="chevron"
                                size={14}
                                className="elb-flow-proof-chevron"
                              />
                            </span>
                            {cell.description && (
                              <span className="elb-flow-proof-description">
                                {cell.description}
                              </span>
                            )}
                          </button>
                        )}
                      </td>
                    );
                  })}
                </tr>
                {opened && (
                  <tr className="elb-flow-proof-open">
                    <td colSpan={steps.length + 1}>
                      <StepExample
                        example={withoutDescription(opened.example)}
                      />
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
