import { walkerJsUrl } from './walkerjs';

describe('walkerJsUrl', () => {
  test('the stage Preview sandbox keeps the stage bundle', () => {
    expect(walkerJsUrl('tagging.walkeros.io')).toBe(
      'https://stage.cdn.walkeros.io/d/pl4y9p4n0dea/walker.js',
    );
  });

  test('every other host loads the prod bundle', () => {
    for (const host of ['www.walkeros.io', 'storybook.walkeros.io', '']) {
      expect(walkerJsUrl(host)).toBe(
        'https://cdn.walkeros.io/d/p4btr05cj4si/walker.js',
      );
    }
  });
});
