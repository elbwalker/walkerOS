import { toGoogleClientId, toGoogleSessionId } from '../googleIds';

describe('Google IDs', () => {
  it.each([
    [toGoogleClientId, 'k3x9q2m4p7r1s8t0', '669192948.1999348588'],
    [toGoogleClientId, 'c00k13', '1284384531.68363087'],
    [toGoogleSessionId, 's1x2y3z4a5b6c7d8', 625562634846502],
    [toGoogleSessionId, 's3ss10n', 2559037869878718],
  ])('%p turns %s into the same ID every time', async (toId, value, id) => {
    expect(await toId(value)).toBe(id);
    expect(await toId(value)).toBe(id);
  });
});
