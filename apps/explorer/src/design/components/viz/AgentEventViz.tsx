import React, { type HTMLAttributes } from 'react';
import { CodeTokens } from '../atoms/CodeTokens';
import { Icon } from '../atoms/Icon';
import { HERO_DIFF } from './data/agent-setup';
import { CodeDiff } from './parts/CodeDiff';
import { tokenizeCode } from './parts/format';
import { VizFrame } from './parts/VizFrame';

export type AgentEventVizProps = HTMLAttributes<HTMLDivElement>;

const EVENT =
  'id: "9f2c41" · data: { total: 89.9, currency: "EUR" } · consent: { analytics: true, marketing: true }';

const DELIVERIES = [
  {
    name: 'GA4',
    kind: 'Analytics',
    sent: 'purchase · value 89.9',
    state: 'analytics ok',
  },
  {
    name: 'Meta CAPI',
    kind: 'Ads · server',
    sent: 'Purchase · event_id "9f2c41"',
    state: 'consent ok · deduplicated',
  },
  {
    name: 'BigQuery',
    kind: 'Warehouse',
    sent: 'order complete · full event',
    state: 'stored',
  },
];

/** From a request to an agent to one event, mapped for every tool. A still picture. */
export function AgentEventViz(props: AgentEventVizProps) {
  return (
    <VizFrame {...props} variant="panel">
      <div className="elb-viz-agent">
        <div className="elb-viz-agent__chat">
          <div className="elb-viz-agent__bar">
            <span className="elb-viz-agent__name">&gt;_ Your agent</span>
            <span>walkerOS MCP</span>
          </div>
          <div className="elb-viz-agent__talk">
            <p className="elb-viz-agent__ask">
              Set up walkerOS with GA4, Meta CAPI and BigQuery. GA4 needs
              analytics consent, Meta needs marketing consent.
            </p>
            <p className="elb-viz-agent__answer">
              Added three destinations. GA4 and Meta each get their own consent
              rule.
            </p>
            <CodeDiff title="flow.json" lines={HERO_DIFF} />
            <p className="elb-viz-agent__check">
              <Icon name="check" size={14} />
              <span>
                <span className="elb-viz-agent__name">walkeros validate</span> ·
                schema, references, examples
              </span>
            </p>
          </div>
        </div>
        <div className="elb-viz-agent__event">
          <span className="elb-viz-kicker">One event</span>
          <div className="elb-viz-agent__card elb-viz-agent__card--event">
            <div className="elb-viz-agent__event-head">
              <span className="elb-viz-agent__event-name">
                <span className="elb-viz-agent__entity">order</span>{' '}
                <span className="elb-viz-agent__action">complete</span>
              </span>
              <span className="elb-viz-agent__note">
                browser + server · one id
              </span>
            </div>
            <div className="elb-viz-agent__fields">
              <CodeTokens tokens={tokenizeCode(EVENT)} />
            </div>
          </div>
          <span className="elb-viz-kicker">Mapped for every tool</span>
          <ul className="elb-viz-agent__deliveries">
            {DELIVERIES.map((delivery) => (
              <li key={delivery.name} className="elb-viz-agent__card">
                <span className="elb-viz-agent__tool">
                  <span className="elb-viz-agent__tool-name">
                    {delivery.name}
                  </span>
                  <span className="elb-viz-agent__note">{delivery.kind}</span>
                </span>
                <span className="elb-viz-agent__sent">
                  <CodeTokens tokens={tokenizeCode(delivery.sent)} />
                </span>
                <span className="elb-viz-agent__state">
                  <Icon name="check" size={14} />
                  {delivery.state}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </VizFrame>
  );
}
