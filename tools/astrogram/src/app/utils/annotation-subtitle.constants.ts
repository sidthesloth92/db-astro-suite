/**
 * Words for the kind of object a target is, drawn under its name in Atlas
 * and in Signal's large card (see `resolveAnnotationSubtitle`).
 */

/** Subtitle of a galaxy whose morphology starts with `S0`. */
export const LENTICULAR_GALAXY = 'Lenticular galaxy';

/** Subtitle of a galaxy whose morphology starts with `SB`. */
export const BARRED_SPIRAL_GALAXY = 'Barred spiral galaxy';

/** Subtitle of a galaxy whose morphology starts with any other `S`. */
export const SPIRAL_GALAXY = 'Spiral galaxy';

/** Subtitle of a galaxy whose morphology starts with `E`. */
export const ELLIPTICAL_GALAXY = 'Elliptical galaxy';

/** Subtitle of a galaxy whose morphology starts with `I`. */
export const IRREGULAR_GALAXY = 'Irregular galaxy';

/** Subtitle of a galaxy whose morphology starts with a lower-case `d` (dE, dSph). */
export const DWARF_GALAXY = 'Dwarf galaxy';

/** Subtitle of a galaxy whose morphology is unknown or unrecognised. */
export const GALAXY = 'Galaxy';

/** Subtitle by object-type code (uppercase), for everything but a plain galaxy. */
export const SUBTITLE_BY_TYPE: Readonly<Record<string, string>> = {
  HII: 'Emission nebula',
  EMN: 'Emission nebula',
  RFN: 'Reflection nebula',
  RNE: 'Reflection nebula',
  DNE: 'Dark nebula',
  NEB: 'Nebula',
  'CL+N': 'Cluster with nebula',
  PN: 'Planetary nebula',
  SNR: 'Supernova remnant',
  OCL: 'Open cluster',
  OPC: 'Open cluster',
  GCL: 'Globular cluster',
  GLC: 'Globular cluster',
  GCLUS: 'Galaxy cluster',
  GPAIR: 'Galaxy pair',
  GTRPL: 'Galaxy triplet',
  GGROUP: 'Galaxy group',
  QSO: 'Quasar',
};
