import { fallbackCommandLabel } from '../command-label.js';

describe('fallbackCommandLabel', () => {
  const commands = ['bundle', 'push', 'telemetry'];

  it('sends unknown for a typed path', () => {
    expect(fallbackCommandLabel(['./flows/acme/flow.json'], commands)).toBe(
      'unknown',
    );
  });

  it('sends unknown for a word that is no registered command', () => {
    expect(fallbackCommandLabel(['bundel', '--help'], commands)).toBe(
      'unknown',
    );
  });

  it('sends a registered command name', () => {
    expect(fallbackCommandLabel(['bundle', '--help'], commands)).toBe('bundle');
  });

  it('labels --version and --help without a command', () => {
    expect(fallbackCommandLabel(['-V'], commands)).toBe('--version');
    expect(fallbackCommandLabel(['--help'], commands)).toBe('--help');
  });
});
