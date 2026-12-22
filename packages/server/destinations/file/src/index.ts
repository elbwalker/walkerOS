import {
  getMappingValue,
  isDefined,
  isString,
  isObject,
  mappedData,
  StepError,
  withoutRemoved,
} from '@walkeros/core';
import type {
  Destination,
  FileWriteStream,
  InitFn,
  PushFn,
  Settings,
} from './types';
import {
  confine,
  createState,
  ensureHandle,
  fileError,
  serialize,
  writeLine,
} from './helpers';

export * as DestinationFile from './types';

const init: InitFn = async ({ config, env, reportError }) => {
  const partial: Partial<Settings> = config?.settings ?? {};
  if (partial.filename === undefined || partial.filename === null)
    throw new StepError('Config settings filename missing', {
      code: 'config',
    });
  if (
    !isString(partial.filename) &&
    !(isObject(partial.filename) || Array.isArray(partial.filename))
  )
    throw new StepError(
      'Config settings filename must be a string or a Mapping.Value',
      { code: 'config' },
    );

  const format = partial.format ?? 'jsonl';
  if (
    (format === 'tsv' || format === 'csv') &&
    (!partial.fields || partial.fields.length === 0)
  )
    throw new StepError(
      `Config settings format '${format}' requires non-empty fields`,
      { code: 'config' },
    );
  if (format === 'jsonl' && partial.fields)
    throw new StepError(
      'Config settings fields applies to tsv and csv; shape a jsonl line with a data mapping',
      { code: 'config' },
    );
  if (partial.basePath !== undefined && !isString(partial.basePath))
    throw new StepError('Config settings basePath must be a string', {
      code: 'config',
    });
  // A mapped name can come from whoever sends events, and the working folder
  // holds the flow's own files.
  if (!isString(partial.filename) && !partial.basePath)
    throw new StepError(
      "Config settings basePath missing: a mapped filename needs a folder of its own, outside the flow's folder",
      { code: 'config' },
    );

  const state = createState(env, reportError);
  const settings: Settings = {
    filename: partial.filename,
    format,
    fields: partial.fields,
    basePath: partial.basePath,
    _state: state,
  };

  // Eager open for static filename: a bad path shows at startup.
  if (isString(settings.filename)) {
    try {
      await ensureHandle(state, settings.filename);
    } catch (err) {
      throw new StepError(`file destination: failed to open the file`, {
        code: 'config',
        cause: err,
      });
    }
  }

  return {
    ...config,
    settings,
  };
};

// A silent rule has no line of its own: nothing to write.
const push: PushFn = async (event, context) => {
  if (!context.rule?.silent) await write(event, context);
};

const write: PushFn = async (event, context) => {
  const { config, collector, logger, rule } = context;
  const settings = config.settings;
  const state = settings?._state;
  if (!settings || !state)
    throw new StepError('file destination: not initialized', {
      code: 'not-ready',
    });

  const format = settings.format ?? 'jsonl';
  const mapped =
    format === 'jsonl'
      ? mappedData(context)
      : mappedData(context, { object: true });
  if (mapped.set && !isDefined(mapped.data)) {
    logger.debug('Data mapping resolved to nothing, nothing written', {
      event: event.name,
    });
    return;
  }

  let filename: string;
  if (isString(settings.filename)) {
    filename = settings.filename;
  } else {
    const resolved = await getMappingValue(event, settings.filename, {
      collector,
    });
    if (!isString(resolved) || resolved.length === 0)
      throw new StepError(
        'file destination: the filename mapping resolved to no name',
        { code: 'missing-input' },
      );
    const confined = settings.basePath && confine(settings.basePath, resolved);
    if (!confined)
      throw new StepError(
        'file destination: the mapped filename leaves basePath',
        { code: 'missing-input' },
      );
    filename = confined;
  }

  let handle: FileWriteStream;
  try {
    handle = await ensureHandle(state, filename);
  } catch (err) {
    throw fileError('open', err);
  }
  try {
    await writeLine(
      handle,
      serialize(
        mapped.set ? mapped.data : withoutRemoved(event, rule),
        format,
        settings.fields,
      ),
    );
  } catch (err) {
    throw fileError('write', err);
  }
};

export const destinationFile: Destination = {
  type: 'file',

  config: {},

  init,

  push,

  async destroy({ config }) {
    const state = config?.settings?._state;
    if (!state) return;
    for (const handle of state.handles.values()) {
      try {
        handle.end();
      } catch {
        // idempotent — ignore end errors on already-closed streams
      }
    }
    state.handles.clear();
  },
};

export default destinationFile;
