import React, { type HTMLAttributes } from 'react';
import { cx } from '../cx';
import { Icon } from '../atoms/Icon';
import { VizFrame } from './parts/VizFrame';

export type ServerPathVizProps = HTMLAttributes<HTMLDivElement>;

const TODAY: ReadonlyArray<{ name: string; note?: string }> = [
  { name: 'Browser' },
  { name: 'sGTM container', note: 'hard to test' },
  { name: 'Hosting partner', note: 'plans by request volume' },
  { name: 'Vendors' },
];

const SOURCES = [
  { name: 'Browser', note: 'browser source' },
  { name: 'Server', note: 'your backend' },
];

const TOOLS = ['GA4', 'Meta CAPI', 'Google Ads', 'BigQuery'];

function Arrow() {
  return (
    <svg
      className="elb-viz-path__arrow"
      aria-hidden="true"
      width="22"
      height="12"
      viewBox="0 0 22 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M1 6h18M15 2l4 4-4 4" />
    </svg>
  );
}

function Node({
  name,
  note,
  tone,
}: {
  name: string;
  note?: string;
  tone?: 'old' | 'problem' | 'core';
}) {
  return (
    <div
      className={cx(
        'elb-viz-path__node',
        tone && `elb-viz-path__node--${tone}`,
      )}
    >
      <span className="elb-viz-path__name">{name}</span>
      {note !== undefined && <span className="elb-viz-path__note">{note}</span>}
    </div>
  );
}

function Points({ good, items }: { good: boolean; items: readonly string[] }) {
  return (
    <ul
      className={cx(
        'elb-viz-path__points',
        good && 'elb-viz-path__points--good',
      )}
    >
      {items.map((item) => (
        <li key={item}>
          <Icon name={good ? 'check' : 'close'} size={12} />
          {item}
        </li>
      ))}
    </ul>
  );
}

/** The way of an event through a hosted tag container, and through walkerOS in your own cloud. */
export function ServerPathViz(props: ServerPathVizProps) {
  return (
    <VizFrame {...props} variant="panel">
      <div className="elb-viz-path">
        <div className="elb-viz-path__part">
          <span className="elb-viz-kicker">Today</span>
          <div className="elb-viz-path__row">
            {TODAY.map((node, index) => (
              <React.Fragment key={node.name}>
                {index > 0 && <Arrow />}
                <Node {...node} tone={node.note ? 'problem' : 'old'} />
              </React.Fragment>
            ))}
          </div>
          <Points
            good={false}
            items={[
              'black box',
              'breaks quietly',
              'third-party controlled',
              'data takes a detour',
            ]}
          />
        </div>
        <div className="elb-viz-path__part elb-viz-path__part--walkeros">
          <span className="elb-viz-kicker elb-viz-kicker--primary">
            With walkerOS
          </span>
          <div className="elb-viz-path__row elb-viz-path__row--walkeros">
            <div className="elb-viz-path__stack">
              {SOURCES.map((node) => (
                <Node key={node.name} {...node} />
              ))}
            </div>
            <Arrow />
            <div className="elb-viz-path__cloud">
              <div className="elb-viz-path__cloud-head">
                <span className="elb-viz-path__cloud-name">Your cloud</span>
                <span className="elb-viz-path__note">
                  AWS · GCP · self-hosted
                </span>
              </div>
              <Node
                name="walkerOS"
                note="collector · consent · mapping"
                tone="core"
              />
            </div>
            <Arrow />
            <div className="elb-viz-path__stack">
              {TOOLS.map((name) => (
                <Node key={name} name={name} />
              ))}
            </div>
          </div>
          <Points
            good
            items={[
              'code you can read and test',
              'sized your way',
              'first-party, data stays with you',
            ]}
          />
        </div>
      </div>
    </VizFrame>
  );
}
