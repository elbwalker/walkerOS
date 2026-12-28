import { requestToData, requestToParameter } from '..';

describe('request', () => {
  const str =
    'a=z&b=0&c=1&d=true&e=false&f=&g=undefined&h=1.1&i%5B0%5D=1&i%5B1%5D=2&j%5Bx%5D=1&j%5By%5D=2&k=en%20coded';

  const obj = {
    a: 'z',
    b: 0,
    c: 1,
    d: true,
    e: false,
    f: '',
    g: 'undefined',
    h: 1.1,
    i: [1, 2],
    j: { x: 1, y: 2 },
    k: 'en coded',
  };

  test('requestToData', async () => {
    expect(requestToData(str)).toStrictEqual(obj);
  });

  test('requestToData keeps to the object it builds', () => {
    const inherited = () => ({ ...Object.getPrototypeOf({}) });
    const data = requestToData(
      'a=1&__proto__[x]=1&b[__proto__][x]=1&c[0][__proto__][x]=1',
    );
    const reached = inherited();
    Reflect.deleteProperty(Object.prototype, 'x');

    expect(reached).toStrictEqual({});
    expect(data).toStrictEqual({ a: 1 });
  });

  test('requestToData reads a huge number as a key, not as a place in a list', () => {
    expect(
      requestToData(
        'a[1000]=1&b[1001]=1&c[0]=x&c[1000000000]=y&c[1000000000][0]=z',
      ),
    ).toStrictEqual({
      a: Object.assign([], { 1000: 1 }),
      b: { 1001: 1 },
      c: ['x'],
    });
  });

  test('requestToData limits the empty places of all lists together', () => {
    const query = Array.from({ length: 40 }, (_, i) => `l${i}[900]=1`).join(
      '&',
    );
    const lists = Object.values(requestToData(query) ?? {});
    const places = lists.map((list) => (Array.isArray(list) ? list.length : 0));

    expect(Math.max(...places)).toBe(901);
    expect(places.reduce((sum, length) => sum + length)).toBeLessThan(10_100);
  });

  test('requestToParameter', async () => {
    expect(requestToParameter(obj)).toBe(str);
  });
});
