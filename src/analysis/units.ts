import path from 'node:path';

/**
 * One emitted JavaScript file handed over by a build tool (spec 002, data-model OutputUnit).
 * `file`: output path relative to `root`, POSIX separators, unique within a call.
 */
export interface OutputUnit {
  file: string;
  /** The emitted code, exactly as written (or as it would be written). */
  code: string;
  /**
   * Source map v3, as JSON text or parsed. `null` → treated as "no source map" (unmapped, origin unknown).
   * `undefined` → looked up on disk next to the file, as the CLI does.
   */
  map?: string | object | null;
  /** Absolute directory the map's `sources` are relative to. Default: directory of `file`. */
  mapDir?: string;
}

/** Units in a stable order, so results do not depend on the host's emit order (research R2). */
export const sortUnits = <T extends { file: string }>(units: readonly T[]): T[] =>
  [...units].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));

/** Default map directory of a unit: the directory of its file. */
export const defaultMapDir = (root: string, file: string) => path.dirname(path.resolve(root, file));
