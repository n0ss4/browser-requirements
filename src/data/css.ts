/**
 * Length units BCD records under one entry instead of one per unit (spec 006 research R2). Mapping a
 * construct to its dataset entry is this project's job; the versions come from the dataset.
 */
export const CSS_UNIT_GROUPS: Readonly<Record<string, { name: string; units: readonly string[] }>> = {
  viewport_percentage_units_dynamic: { name: 'dynamic viewport units (dvh, dvw…)', units: ['dvh', 'dvw', 'dvi', 'dvb', 'dvmin', 'dvmax'] },
  viewport_percentage_units_large: { name: 'large viewport units (lvh, lvw…)', units: ['lvh', 'lvw', 'lvi', 'lvb', 'lvmin', 'lvmax'] },
  viewport_percentage_units_small: { name: 'small viewport units (svh, svw…)', units: ['svh', 'svw', 'svi', 'svb', 'svmin', 'svmax'] },
  container_query_length_units: { name: 'container query units (cqw, cqi…)', units: ['cqw', 'cqh', 'cqi', 'cqb', 'cqmin', 'cqmax'] },
};

/** A CSS identifier as BCD uses them for keywords and names; excludes notes such as `is_animatable`. */
export const CSS_IDENT = /^[a-z][a-z0-9-]*$/;
