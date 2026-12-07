/*
 * The development pre-loader of the webpack/Rspack integration (research R10). It holds no state and imports
 * nothing at runtime: the plugin registers one handler per compiler in a registry shared through
 * `Symbol.for`, so the loader finds it whichever copy of the package webpack loads it from.
 */

/** `(absolute resource path, original source) → source with the warning appended, or null`. */
export type DevHandler = (file: string, code: string) => string | null;

interface LoaderContext {
  resourcePath: string;
  _compiler?: object;
  callback(error: Error | null, content?: string | Buffer, map?: unknown, meta?: unknown): void;
}

export const DEV_HANDLERS = Symbol.for('browser-requirements.webpack.dev');

/** The registry of development handlers, keyed by compiler. */
export function devHandlers(): WeakMap<object, DevHandler> {
  const holder = globalThis as { [DEV_HANDLERS]?: WeakMap<object, DevHandler> };
  return (holder[DEV_HANDLERS] ??= new WeakMap());
}

/** Returns the module unchanged, or with one `console.warn` appended; the incoming map passes through. */
export default function browserRequirementsLoader(this: LoaderContext, source: string | Buffer, map?: unknown, meta?: unknown): void {
  const handler = this._compiler ? devHandlers().get(this._compiler) : undefined;
  const code = typeof source === 'string' ? source : source.toString('utf8');
  this.callback(null, handler?.(this.resourcePath, code) ?? source, map, meta);
}
