import React, {
  useEffect,
  useId,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import { cx } from '../cx';
import { CodeTokens } from '../atoms/CodeTokens';
import { Tabs } from '../atoms/Tabs';
import {
  FLOW_OPTIONS,
  FLOW_START,
  buildFlow,
  flowPrompt,
  optionKey,
  pickedSteps,
  toggleOption,
  type FlowOption,
  type FlowPlatform,
  type FlowSelection,
} from './data/flow-builder';
import { tokenizeCode } from './parts/format';
import { changedLines, formatJson } from './parts/json';
import { VizFrame } from './parts/VizFrame';

export type FlowBuilderProps = HTMLAttributes<HTMLDivElement>;

const PLATFORMS: ReadonlyArray<{ id: FlowPlatform; label: string }> = [
  { id: 'web', label: 'Browser' },
  { id: 'server', label: 'Server' },
];

/** Some options are two uses of one package, such as GA4 and Google Ads. */
const PACKAGE_COUNT = new Set(FLOW_OPTIONS.map((option) => option.package))
  .size;

/** Room left above the changed lines when the code scrolls to them. */
const SCROLL_ROOM = 48;

function Chip({
  label,
  pressed,
  onClick,
}: {
  label: string;
  pressed: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="elb-viz-flow__chip"
      aria-pressed={pressed}
      onClick={onClick}
    >
      {label}
    </button>
  );
}

/** One stage of the flow: its number, name and what it is about, then the options. */
function Stage({
  number,
  title,
  about,
  children,
}: {
  number: string;
  title: string;
  about: string;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <section className="elb-viz-flow__stage" aria-labelledby={titleId}>
      <div className="elb-viz-flow__stage-head">
        <span className="elb-viz-flow__number" aria-hidden="true">
          {number}
        </span>
        <h3 id={titleId} className="elb-viz-flow__title">
          {title}
        </h3>
        <span className="elb-viz-flow__text">{about}</span>
      </div>
      {children}
    </section>
  );
}

function count(amount: number, word: string): string {
  return `${amount} ${word}${amount === 1 ? '' : 's'}`;
}

/** The options of one kind on one platform, by group, in the data's order. */
function groups(
  platform: FlowPlatform,
  kind: 'source' | 'destination',
): Array<[string, FlowOption[]]> {
  const byGroup = new Map<string, FlowOption[]>();
  for (const option of FLOW_OPTIONS) {
    if (option.platform !== platform || option.kind !== kind) continue;
    const group = byGroup.get(option.group);
    if (group) group.push(option);
    else byGroup.set(option.group, [option]);
  }
  return Array.from(byGroup);
}

/**
 * Pick sources, rules and destinations and read the flow file they make, with
 * the same setup as a request to an agent. The lines a pick changed are marked
 * and scrolled into view inside the code pane.
 */
export function FlowBuilder(props: FlowBuilderProps) {
  const [selection, setSelection] = useState<FlowSelection>(FLOW_START);
  const [before, setBefore] = useState<readonly string[]>();
  const codeRef = useRef<HTMLDivElement>(null);

  const lines = formatJson(buildFlow(selection)).split('\n');
  const [from, to] = before ? changedLines(before, lines) : [0, 0];
  const { sources, transformers, destinations } = pickedSteps(selection);
  const platformLabel = PLATFORMS.find(
    ({ id }) => id === selection.platform,
  )?.label;

  // Only the pane scrolls, never the page. The pane is positioned, so a line's
  // offsetTop counts from its top.
  useEffect(() => {
    const pane = codeRef.current;
    const line = pane?.children[from];
    if (pane && from < to && line instanceof HTMLElement)
      pane.scrollTop = Math.max(0, line.offsetTop - SCROLL_ROOM);
  }, [from, to, selection]);

  const change = (next: FlowSelection) => {
    setBefore(next.platform === selection.platform ? lines : undefined);
    setSelection(next);
  };
  const chip = (option: FlowOption) => (
    <Chip
      key={optionKey(option)}
      label={option.label}
      pressed={selection.picked.includes(optionKey(option))}
      onClick={() => change(toggleOption(selection, option))}
    />
  );
  const grouped = (kind: 'source' | 'destination') =>
    groups(selection.platform, kind).map(([group, options]) => (
      <div
        key={group}
        className="elb-viz-flow__group"
        role="group"
        aria-label={group}
      >
        <span className="elb-viz-flow__group-name" aria-hidden="true">
          {group}
        </span>
        {options.map(chip)}
      </div>
    ));

  return (
    <VizFrame {...props} variant="panel">
      <div className="elb-viz-flow">
        <div className="elb-viz-flow__pick">
          <div className="elb-viz-flow__bar">
            <span className="elb-viz-kicker">
              Build a flow · {PACKAGE_COUNT} packages
            </span>
            <Tabs
              items={PLATFORMS}
              value={selection.platform}
              onChange={(platform) => change({ ...selection, platform })}
              label="Where it runs"
            />
          </div>
          <div role="tabpanel" aria-label={platformLabel}>
            <Stage number="01" title="Collect" about="Where events come from.">
              {grouped('source')}
            </Stage>
            <Stage
              number="02"
              title="Process"
              about="Rules every event passes."
            >
              <div className="elb-viz-flow__group">
                <Chip
                  label="Consent rules"
                  pressed={selection.consent}
                  onClick={() =>
                    change({ ...selection, consent: !selection.consent })
                  }
                />
                <Chip
                  label="Purchase mapping"
                  pressed={selection.mapping}
                  onClick={() =>
                    change({ ...selection, mapping: !selection.mapping })
                  }
                />
                {FLOW_OPTIONS.filter(
                  (option) =>
                    option.kind === 'transformer' &&
                    option.platform === selection.platform,
                ).map(chip)}
              </div>
            </Stage>
            <Stage number="03" title="Deliver" about="Where events go.">
              {grouped('destination')}
            </Stage>
          </div>
        </div>
        <div className="elb-viz-flow__result">
          <div className="elb-viz-flow__prompt">
            <span className="elb-viz-kicker">Ask your agent</span>
            <p className="elb-viz-flow__ask">“{flowPrompt(selection)}”</p>
          </div>
          <div className="elb-viz-flow__file">
            <span className="elb-viz-flow__file-name">flow.json</span>
            <span role="status">
              {[
                count(sources.length, 'source'),
                ...(transformers.length > 0
                  ? [count(transformers.length, 'transformer')]
                  : []),
                count(destinations.length, 'destination'),
              ].join(' · ')}
            </span>
          </div>
          <div
            ref={codeRef}
            className="elb-viz-flow__code"
            role="region"
            aria-label="flow.json"
            tabIndex={0}
          >
            {lines.map((line, index) => (
              <div
                key={index}
                className={cx(
                  'elb-viz-flow__line',
                  index >= from && index < to && 'elb-viz-flow__line--changed',
                )}
              >
                <CodeTokens tokens={tokenizeCode(line)} />
              </div>
            ))}
          </div>
          <div className="elb-viz-flow__command">
            <span className="elb-viz-prompt" aria-hidden="true">
              ${' '}
            </span>
            npx @walkeros/cli bundle flow.json -o dist/
          </div>
        </div>
      </div>
    </VizFrame>
  );
}
