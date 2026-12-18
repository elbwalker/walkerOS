import type { CapturedFile, SpyEnv, SpyState } from '../examples/env';
import type { FileWriteStream } from '../types';

/**
 * A fresh spy env per test: the exported `examples.env.push` keeps one
 * captured-file state for every test that uses it.
 */
export function makeSpyEnv(): SpyEnv {
  const state: SpyState = {
    captured: new Map(),
    mkdirCalls: [],
  };
  return {
    _spy: state,
    fs: {
      createWriteStream: (path) => {
        const existing = state.captured.get(path);
        const file: CapturedFile = existing ?? {
          filename: path,
          lines: [],
          ended: false,
        };
        if (!existing) state.captured.set(path, file);
        const stream: FileWriteStream = {
          write(chunk, callback) {
            file.lines.push(chunk);
            callback();
            return true;
          },
          end() {
            file.ended = true;
          },
        };
        return stream;
      },
      mkdir: async (path) => {
        state.mkdirCalls.push(path);
      },
    },
  };
}
