import type { AttributeNode, ResolvedProperty } from '../types';
import type { WalkerOS } from '@walkeros/core';
import type { EventLogRecord } from '@walkeros/explorer/design/components';
import { EventLog, TagTree } from '@walkeros/explorer/design/components';
import { bg, fg, fg2, link } from '@walkeros/explorer/design';
import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { AddonPanel, TabsView } from 'storybook/internal/components';
import { useChannel, useStorybookApi } from 'storybook/manager-api';
import { ThemeProvider, useTheme } from 'storybook/theming';
import {
  STORY_ARGS_UPDATED,
  CURRENT_STORY_WAS_SET,
  SELECT_STORY,
  STORY_RENDERED,
} from 'storybook/internal/core-events';

import { ADDON_ID, EVENTS } from '../constants';
import { DesignRoot } from './DesignRoot';
import { Toolbar } from './Toolbar';
import { addLive, pageRecords } from '../utils/eventRecords';
import { skeletonRows } from '../utils/skeletonRows';

interface PanelProps {
  active: boolean;
}

export const Panel: React.FC<PanelProps> = memo(function MyPanel(props) {
  const theme = useTheme();
  const mode = theme.base === 'light' ? 'light' : 'dark';
  const api = useStorybookApi();
  const story = api.getCurrentStoryData();
  const { parameters } = story || {};

  const defaultConfig = {
    autoRefresh: true,
    prefix: 'data-elb',
  };

  const config = {
    ...defaultConfig,
    ...parameters?.[ADDON_ID],
  };

  // Highlights are now local state, not persistent config
  const [highlights, setHighlights] = useState({
    context: false,
    entity: false,
    property: false,
    action: false,
    globals: false,
  });

  const [events, setState] = useState<WalkerOS.Event[]>([]);
  const [liveEvents, setLiveEvents] = useState<EventLogRecord[]>([]);
  const liveCount = useRef(0);
  const [selectedEvent, setSelectedEvent] = useState<number | null>(null);
  const [selectedLive, setSelectedLive] = useState<number | null>(null);
  const [skeleton, setSkeleton] = useState<{
    nodes: AttributeNode[];
    globals: ResolvedProperty[];
  }>({ nodes: [], globals: [] });
  // Under CSF 4 a preview without walkerOS() in its addons never answers. The
  // empty states say so once a request went out and nothing answered yet.
  const [connected, setConnected] = useState(false);
  const [requested, setRequested] = useState(false);

  const toggleHighlight = (type: keyof typeof highlights) => {
    const newHighlights = {
      ...highlights,
      [type]: !highlights[type],
    };
    setHighlights(newHighlights);

    // Send highlighting update to preview with current config + highlights
    emit(EVENTS.HIGHLIGHT, { ...config, highlights: newHighlights });
  };

  // https://storybook.js.org/docs/react/addons/addons-api#usechannel
  const emit = useChannel({
    [EVENTS.RESULT]: (newEvents: WalkerOS.Event[]) => {
      setConnected(true);
      setState(newEvents);
    },
    [EVENTS.LIVE_EVENT]: (event: WalkerOS.Event) => {
      setConnected(true);
      const seq = ++liveCount.current;
      setLiveEvents((prev) =>
        addLive(prev, { ...event, timestamp: Date.now() }, seq),
      );
    },
    [EVENTS.ATTRIBUTES_RESULT]: (result: {
      nodes: AttributeNode[];
      globals: ResolvedProperty[];
    }) => {
      setConnected(true);
      setSkeleton(result);
    },
  });

  const updateEvents = useCallback(() => {
    setRequested(true);
    emit(EVENTS.REQUEST, { ...config, highlights });
  }, [config, highlights, emit]);

  const updateAttributes = useCallback(() => {
    setRequested(true);
    emit(EVENTS.ATTRIBUTES_REQUEST, { ...config, highlights });
  }, [config, highlights, emit]);

  // Initial auto-refresh on page load
  useEffect(() => {
    if (config.autoRefresh) {
      updateEvents();
      updateAttributes();
    }
  }, []); // Only run once on mount

  // Auto-refresh on story navigation and args updates
  useEffect(() => {
    if (!config.autoRefresh) return;

    // Events to listen for
    const storyEvents = [
      CURRENT_STORY_WAS_SET,
      SELECT_STORY,
      STORY_RENDERED,
      STORY_ARGS_UPDATED,
    ];

    // Combined update function for events and attributes
    const updateAll = () => {
      updateEvents();
      updateAttributes();
    };

    // Listen for story navigation and control changes
    storyEvents.forEach((event) => api.on(event, updateAll));
    // Cleanup listeners on unmount
    return () => storyEvents.forEach((event) => api.off(event, updateAll));
  }, [api, updateEvents, updateAttributes, config.autoRefresh]);

  const getEventTitle = (events: WalkerOS.Event[]) =>
    `Events (${events.length})`;

  const getLiveEventTitle = () => `Live Events (${liveEvents.length})`;

  const clearLiveEvents = () => {
    liveCount.current = 0;
    setLiveEvents([]);
    setSelectedLive(null);
  };

  const formatTime = (timestamp: number) => {
    return new Date(timestamp).toLocaleTimeString();
  };

  const tagRows = skeletonRows(skeleton.nodes, skeleton.globals);

  // What an empty log says: the missing wiring, else what brings events.
  const emptyText = (text: string) =>
    !connected && requested
      ? 'No answer from the walkerOS preview yet. With CSF 4 (definePreview), add walkerOS() from @walkeros/storybook-addon to its addons.'
      : text;

  return (
    <AddonPanel {...props}>
      {/* Storybook draws this tab row outside the shadow root, so it takes the
          design constants: the design Tabs' muted text and link-coloured edge. */}
      <ThemeProvider
        theme={{
          ...theme,
          barTextColor: fg2[mode],
          barHoverColor: fg[mode],
          barSelectedColor: link[mode],
        }}
      >
        <TabsView
          defaultSelected="live"
          backgroundColor={bg[mode]}
          // Keep hidden panels mounted so an open event stays open across tab switches.
          panelProps={{ renderAllChildren: true }}
          tabs={[
            {
              id: 'events',
              title: getEventTitle(events),
              children: (
                <DesignRoot>
                  <Toolbar
                    action={{ label: 'Update events', onClick: updateEvents }}
                    highlights={highlights}
                    toggleHighlight={toggleHighlight}
                  />
                  <EventLog
                    className="elb-addon-log"
                    records={pageRecords(events)}
                    selectedSeq={selectedEvent}
                    onSelect={setSelectedEvent}
                    emptyText={emptyText(
                      'Tag an element of the story and its events show up here.',
                    )}
                  />
                </DesignRoot>
              ),
            },
            {
              id: 'live',
              title: getLiveEventTitle(),
              children: (
                <DesignRoot>
                  <Toolbar
                    highlights={highlights}
                    toggleHighlight={toggleHighlight}
                  />
                  <EventLog
                    className="elb-addon-log"
                    records={liveEvents}
                    selectedSeq={selectedLive}
                    onSelect={setSelectedLive}
                    onClear={clearLiveEvents}
                    emptyText={emptyText(
                      'Interact with the story and its events show up here.',
                    )}
                  />
                </DesignRoot>
              ),
            },
            {
              id: 'attributes',
              title: `Skeleton (${tagRows.length})`,
              children: (
                <DesignRoot>
                  <Toolbar
                    action={{
                      label: 'Update skeleton',
                      onClick: updateAttributes,
                    }}
                    highlights={highlights}
                    toggleHighlight={toggleHighlight}
                  />
                  <TagTree
                    key={story?.id}
                    rows={tagRows}
                    emptyText={emptyText(
                      'Tag an element of the story, for example with data-elb, and it shows up here.',
                    )}
                  />
                </DesignRoot>
              ),
            },
          ]}
        />
      </ThemeProvider>
    </AddonPanel>
  );
});
