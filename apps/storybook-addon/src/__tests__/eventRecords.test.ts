import { addLive, pageRecords } from '../utils/eventRecords';

const names = (records: ReturnType<typeof pageRecords>) =>
  // EventLog lists its records newest (last) first.
  [...records].reverse().map(({ seq, event }) => `#${seq} ${event.name}`);

test('the page events read top to bottom as tagged on the page', () => {
  expect(
    names(
      pageRecords([
        { entity: 'promotion', action: 'visible' },
        { entity: 'promotion', action: 'click' },
      ]),
    ),
  ).toEqual(['#1 promotion visible', '#2 promotion click']);
});

test('live events keep their number when the oldest drop out of the log', () => {
  const log = Array.from({ length: 52 }, (_, at) => at + 1).reduce<
    ReturnType<typeof addLive>
  >(
    (records, n) => addLive(records, { name: `page ${n}`, timestamp: n }, n),
    [],
  );
  expect(log).toHaveLength(50);
  expect([log[0].seq, log[49].seq]).toEqual([3, 52]);
});
