import type {
  AnnotationFilterTile,
  AnnotationTypeFilterTile,
} from '../models/annotation-filter-tile.model';

/** The star class tiles of the Filters panel's "Stars" section, in display order. */
export const ANNOTATION_STAR_FILTER_TILES: readonly AnnotationFilterTile[] = [
  {
    filter: 'showNamedStars',
    label: 'Named Stars',
    tooltip: 'Show stars that have a proper name (e.g. Vega, Polaris).',
  },
  {
    filter: 'showHDStars',
    label: 'HD Stars',
    tooltip: 'Show Henry Draper (HD) catalogue stars, limited by the magnitude slider.',
  },
  {
    filter: 'showFieldStars',
    label: 'Unnamed Survey Stars',
    tooltip:
      'Show stars that have no name and no HD number, only a number from a sky survey such as Gaia DR3. Limited by the magnitude slider. They appear as small marks. Use Show labels beside this option to add their numbers.',
  },
];

/** The plain catalogue tiles of the Filters panel's "Catalogs" section, in display order. */
export const ANNOTATION_CATALOG_FILTER_TILES: readonly AnnotationFilterTile[] = [
  { filter: 'showMessier', label: 'Messier', tooltip: 'Show Messier catalogue objects (M 1 to M 110).' },
  { filter: 'showNGC', label: 'NGC', tooltip: 'Show New General Catalogue (NGC) deep-sky objects.' },
  { filter: 'showIC', label: 'IC', tooltip: 'Show Index Catalogue (IC) deep-sky objects.' },
  { filter: 'showCaldwell', label: 'Caldwell', tooltip: 'Show Caldwell catalogue showpiece objects.' },
  { filter: 'showSharpless', label: 'Sharpless', tooltip: 'Show Sharpless (Sh2) emission-nebula regions.' },
  {
    filter: 'showLyndsNebulae',
    label: 'LDN / LBN',
    tooltip:
      'Show the numbered dark (LDN) and bright (LBN) nebula patches of the Lynds catalogues. Most have no name, distance or size, so they start off. Nebulae must be on too.',
  },
];

/** Tiles of the Filters panel's "Object types" section, in display order. */
export const ANNOTATION_TYPE_FILTER_TILES: readonly AnnotationTypeFilterTile[] = [
  {
    filter: 'showGalaxies',
    kind: 'galaxy',
    label: 'Galaxies',
    tooltip: 'Show galaxies.',
    swatchLabel: 'Color for galaxies',
    swatchTooltip: 'Ring and label color of galaxies.',
  },
  {
    filter: 'showAbellClusters',
    kind: 'galaxy-cluster',
    label: 'Galaxy Clusters',
    tooltip: 'Show galaxy clusters from the Abell catalogue.',
    swatchLabel: 'Color for galaxy clusters',
    swatchTooltip: 'Ring and label color of galaxy clusters.',
  },
  {
    filter: 'showOpenClusters',
    kind: 'open-cluster',
    label: 'Open Clusters',
    tooltip: 'Show open star clusters.',
    swatchLabel: 'Color for open clusters',
    swatchTooltip: 'Ring and label color of open clusters.',
  },
  {
    filter: 'showGlobularClusters',
    kind: 'globular-cluster',
    label: 'Globular Clusters',
    tooltip: 'Show globular star clusters.',
    swatchLabel: 'Color for globular clusters',
    swatchTooltip: 'Ring and label color of globular clusters.',
  },
  {
    filter: 'showPlanetaryNebulae',
    kind: 'planetary-nebula',
    label: 'Planetary Nebulae',
    tooltip: 'Show planetary nebulae.',
    swatchLabel: 'Color for planetary nebulae',
    swatchTooltip: 'Ring and label color of planetary nebulae.',
  },
  {
    filter: 'showNebulae',
    kind: 'nebula',
    label: 'Nebulae',
    tooltip: 'Show emission, reflection and dark nebulae.',
    swatchLabel: 'Color for nebulae',
    swatchTooltip: 'Ring and label color of nebulae.',
  },
  {
    filter: 'showSupernovaRemnants',
    kind: 'supernova-remnant',
    label: 'Supernova Remnants',
    tooltip: 'Show supernova remnants, the expanding shells left by exploded stars.',
    swatchLabel: 'Color for supernova remnants',
    swatchTooltip: 'Ring and label color of supernova remnants.',
  },
  {
    filter: 'showQuasars',
    kind: 'quasar',
    label: 'Quasars',
    tooltip: 'Show quasars and active galactic nuclei.',
    swatchLabel: 'Color for quasars',
    swatchTooltip: 'Ring and label color of quasars.',
  },
];
