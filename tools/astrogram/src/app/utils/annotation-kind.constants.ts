import type { AnnotationKind, AnnotationKindLabel } from '../models/annotation-kind.model';

/**
 * Object-type codes behind each annotation kind (OpenNGC codes and SIMBAD
 * OTYPEs, all uppercase). One source for both the filter toggles and the
 * per-kind colour, so an object hidden by a toggle and an object drawn in a
 * kind's colour are always decided by the same set. The sets are disjoint.
 */

/** Type codes of stars. */
export const STAR_TYPES: ReadonlySet<string> = new Set([
  'STAR',
  '*',
  '**',
  '*ASS',
  'V*',
  'CE*',
  'RR*',
  'LP*',
  'MI*',
  'SR*',
  'NO*',
  'SN*',
  'WR*',
  'C*',
  'BE*',
  'HB*',
  'WD*',
  'N*',
  'TT*',
  'AE*',
  'HS*',
  'S*',
  'SG*',
  'S*R',
  'S*B',
  'S*Y',
  'EM*',
  'OR*',
]);

/** Type codes of galaxies (single, paired, grouped and active). */
export const GALAXY_TYPES: ReadonlySet<string> = new Set([
  'G',
  'GPAIR',
  'GTRPL',
  'GGROUP',
  'GX',
  'GIP',
  'GIG',
  'GIC',
  'BCLG',
  'SY*',
  'SY1',
  'SY2',
  'LINER',
  'EMG',
]);

/** Type codes of open clusters and stellar associations. */
export const OPEN_CLUSTER_TYPES: ReadonlySet<string> = new Set([
  'OCL',
  'CL+N',
  'OPC',
  'CL*',
  'AS*',
  'OAS',
]);

/** Type codes of globular clusters. */
export const GLOBULAR_CLUSTER_TYPES: ReadonlySet<string> = new Set(['GCL', 'GLC']);

/** Type codes of planetary nebulae. */
export const PLANETARY_NEBULA_TYPES: ReadonlySet<string> = new Set(['PN']);

/** Type codes of emission, reflection and dark nebulae. */
export const NEBULA_TYPES: ReadonlySet<string> = new Set([
  'HII',
  'EMN',
  'NEB',
  'RFN',
  'DARKNEB',
  'NOVA',
  'RNE',
  'MOC',
  'DNE',
  'EMO',
  'BUB',
  'HH',
]);

/** Type codes of supernova remnants. */
export const SUPERNOVA_REMNANT_TYPES: ReadonlySet<string> = new Set(['SNR']);

/** Type codes of galaxy clusters. */
export const GALAXY_CLUSTER_TYPES: ReadonlySet<string> = new Set(['GCLUS', 'CLG']);

/** Type codes of quasars and other active galactic nuclei. */
export const QUASAR_TYPES: ReadonlySet<string> = new Set(['QSO', 'BLA', 'AGN']);

/** Display names of every kind: capitalised singular and mid-sentence plural. */
export const ANNOTATION_KIND_LABELS: Readonly<Record<AnnotationKind, AnnotationKindLabel>> = {
  galaxy: { singular: 'Galaxy', plural: 'galaxies' },
  'open-cluster': { singular: 'Open cluster', plural: 'open clusters' },
  'globular-cluster': { singular: 'Globular cluster', plural: 'globular clusters' },
  'planetary-nebula': { singular: 'Planetary nebula', plural: 'planetary nebulae' },
  nebula: { singular: 'Nebula', plural: 'nebulae' },
  'supernova-remnant': { singular: 'Supernova remnant', plural: 'supernova remnants' },
  quasar: { singular: 'Quasar', plural: 'quasars' },
  star: { singular: 'Star', plural: 'stars' },
  'galaxy-cluster': { singular: 'Galaxy cluster', plural: 'galaxy clusters' },
  other: { singular: 'Object', plural: 'objects' },
};
