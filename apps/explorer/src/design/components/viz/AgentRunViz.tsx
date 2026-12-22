import React, { type HTMLAttributes, type ReactNode } from 'react';
import { cx } from '../cx';
import { Icon } from '../atoms/Icon';
import {
  DEPLOY_RUNS,
  RUN_DIFF,
  SIMULATE_RUNS,
  type CliRun,
} from './data/agent-setup';
import { CodeDiff } from './parts/CodeDiff';
import { VizFrame } from './parts/VizFrame';

export type AgentRunVizProps = HTMLAttributes<HTMLDivElement>;

function Run({ run }: { run: CliRun }) {
  return (
    <div className="elb-viz-run__cli">
      <div className="elb-viz-run__command">
        <span className="elb-viz-prompt" aria-hidden="true">
          ${' '}
        </span>
        {run.command}
        {run.highlight !== undefined && (
          <>
            {' '}
            <span className="elb-viz-run__highlight">{run.highlight}</span>
          </>
        )}
      </div>
      <div
        className={cx(
          'elb-viz-run__output',
          run.result === 'ok' && 'elb-viz-run__output--ok',
        )}
      >
        {run.result === 'ok' && <Icon name="check" size={14} />}
        <span>{run.output}</span>
      </div>
    </div>
  );
}

const STEPS: ReadonlyArray<{ title: string; content: ReactNode }> = [
  {
    title: 'Ask',
    content: (
      <>
        <p className="elb-viz-run__ask">
          <span className="elb-viz-run__caret" aria-hidden="true">
            &gt;{' '}
          </span>
          Set up walkerOS for GA4 and Meta CAPI, only with marketing consent.
        </p>
        <p className="elb-viz-run__answer">
          Added <strong>meta</strong> to flow.json with a consent rule and a
          Purchase mapping.
        </p>
      </>
    ),
  },
  { title: 'Review', content: <CodeDiff lines={RUN_DIFF} /> },
  {
    title: 'Simulate',
    content: SIMULATE_RUNS.map((run, index) => <Run key={index} run={run} />),
  },
  {
    title: 'Deploy',
    content: DEPLOY_RUNS.map((run, index) => <Run key={index} run={run} />),
  },
];

/** One change from request to bundle: ask, review, simulate, deploy. A still picture. */
export function AgentRunViz(props: AgentRunVizProps) {
  return (
    <VizFrame {...props} variant="panel">
      <div className="elb-viz-run">
        <div className="elb-viz-run__bar">
          <span className="elb-viz-run__dots" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
          ~/shop · your agent + walkerOS CLI
        </div>
        <ol className="elb-viz-run__steps">
          {STEPS.map((step, index) => (
            <li key={step.title} className="elb-viz-run__step">
              <div className="elb-viz-run__label">
                <span className="elb-viz-run__number" aria-hidden="true">
                  0{index + 1}
                </span>
                {step.title}
              </div>
              <div className="elb-viz-run__content">{step.content}</div>
            </li>
          ))}
        </ol>
      </div>
    </VizFrame>
  );
}
