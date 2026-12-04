import type {
  EventLogEvent,
  EventLogRecord,
} from '@walkeros/explorer/design/components';

/** Live events kept in the log. */
const LIVE_CAP = 50;

interface PageEvent extends Omit<EventLogEvent, 'name'> {
  name?: string;
}

/**
 * The events tagged on the page, as EventLog's records. EventLog lists its
 * last record first, so the records are reversed: the list reads top to bottom
 * as the page does.
 */
export function pageRecords(events: readonly PageEvent[]): EventLogRecord[] {
  return events
    .map((event, at) => ({
      seq: at + 1,
      event: {
        ...event,
        name: event.name ?? `${event.entity} ${event.action}`,
      },
    }))
    .reverse();
}

/** The log with one more live event; `seq` counts on when old events drop out. */
export function addLive(
  records: readonly EventLogRecord[],
  event: EventLogEvent,
  seq: number,
): EventLogRecord[] {
  return [...records, { seq, event }].slice(-LIVE_CAP);
}
