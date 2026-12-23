import { CatalogObject } from "../models/solve.model.js";
import {
  CATALOG_FLAG,
  CATALOG_LABEL_PRIORITY,
  GALAXY_SURVEY_CATALOGS,
  STAR_TYPES,
  STAR_COINCIDENCE_DEG,
  DSO_MERGE_BASE_DEG,
  DSO_MERGE_SIZE_FRACTION,
} from "../constants/catalog.constants.js";
import { categoryLabel, classifyType } from "./object-classifier.util.js";
import { rankDesignation } from "./designation-rank.util.js";
import {
  designationKey,
  normalizeName,
  formatDesignation,
} from "./designation-key.util.js";

/**
 * Angular separation in degrees between two RA/Dec points, using the local
 * small-angle approximation (fine at the arcsecond scale this is used for).
 *
 * @param {{ra:number,dec:number}} a
 * @param {{ra:number,dec:number}} b
 * @returns {number}
 */
function separationDeg(a, b) {
  const cosDec = Math.cos(((a.dec ?? 0) * Math.PI) / 180);
  const dRa = (a.ra - b.ra) * cosDec;
  const dDec = a.dec - b.dec;
  return Math.sqrt(dRa * dRa + dDec * dDec);
}

/**
 * Lists every designation one catalogue entry carries: its name and, when the
 * entry has one, its second designation (`altName`, for example the PGC number
 * of a galaxy listed under its UGC name). The name always comes first.
 *
 * @param {CatalogObject} obj
 * @returns {string[]}
 */
function designationsOf(obj) {
  return [obj.name, obj.altName].filter((d) => d != null && d !== "");
}

/**
 * Builds the alias list for one object from its member designations: deduped by
 * name and ordered by designation quality (name-pattern aware) so the most
 * recognisable, human-readable name leads. A member's second designation
 * (`altName`) joins the list right after its name, so it follows the name
 * whenever the two rank the same.
 *
 * @param {CatalogObject[]} members
 * @returns {{name:string,type:string,magnitude:(number|null),source:string,catalog:(string|undefined)}[]}
 */
function gatherAliases(members) {
  const byName = new Map();
  for (const m of members) {
    for (const designation of designationsOf(m)) {
      const key = normalizeName(designation);
      if (!key || byName.has(key)) continue;
      byName.set(key, {
        name: formatDesignation(designation),
        type: m.type,
        magnitude: m.magnitude ?? null,
        source: m.source,
        catalog: m.catalog,
      });
    }
  }
  return [...byName.values()].sort(
    (a, b) =>
      rankDesignation(b.name, b.catalog) - rankDesignation(a.name, a.catalog),
  );
}

/**
 * Flags of a merged object: those of its representative member, except the
 * "distance copied from another row" bit, which describes the distance and so
 * follows the member that supplied it.
 *
 * @param {CatalogObject} rep - The representative member
 * @param {CatalogObject | null} distanceSource - The member that supplied the distance
 * @returns {number | null} The merged bit mask, or null when no member involved has flags
 */
function mergeFlags(rep, distanceSource) {
  if (rep.flags == null && distanceSource?.flags == null) return null;
  const own = (rep.flags ?? 0) & ~CATALOG_FLAG.DISTANCE_FROM_OTHER_ROW;
  const distance = (distanceSource?.flags ?? 0) & CATALOG_FLAG.DISTANCE_FROM_OTHER_ROW;
  return own | distance;
}

/**
 * Tells whether a member makes a better representative of its cluster than
 * another: the one with the more recognisable designation, and between two
 * equally good designations the one of the catalogue with the higher label
 * priority. The second rule matters when two catalogues list an object under
 * the same name: the planetary nebula catalogue also calls the Helix
 * `NGC 7293`, and the object must stay an `NGC/IC` one.
 *
 * @param {CatalogObject} candidate
 * @param {CatalogObject} best
 * @returns {boolean} True when the candidate should replace the current best
 */
function outranks(candidate, best) {
  const rank = rankDesignation(candidate.name, candidate.catalog);
  const bestRank = rankDesignation(best.name, best.catalog);
  if (rank !== bestRank) return rank > bestRank;
  return (CATALOG_LABEL_PRIORITY[candidate.catalog] ?? 0) > (CATALOG_LABEL_PRIORITY[best.catalog] ?? 0);
}

/**
 * Constructs one display object from a cluster of member designations that all
 * refer to the SAME physical object. The primary name/type/position come from
 * the best-ranked member (the most human-readable designation); `commonName`,
 * `magnitude`, `sizeArcmin`, `distanceLy`, `redshift` and `morphType` are
 * filled from the first member that has them, the representative first.
 *
 * Values that only mean something together stay together: the magnitude band
 * comes from the member that supplied the magnitude, the distance method from
 * the member that supplied the distance, and the axis ratio and position angle
 * from one and the same member.
 *
 * @param {CatalogObject[]} members
 * @returns {CatalogObject}
 */
function buildSurvivor(members) {
  const rep = members.reduce((best, m) => (outranks(m, best) ? m : best), members[0]);
  const pick = (select) => {
    for (const m of members) {
      const v = select(m);
      if (v != null && v !== "") return v;
    }
    return null;
  };
  // The member a value is taken from: the representative when it has one,
  // else the first member that does. Matches `rep.x ?? pick(...)` below.
  const sourceOf = (has) => [rep, ...members].find(has) ?? null;
  const magnitudeSource = sourceOf((m) => m.magnitude != null);
  const distanceSource = sourceOf((m) => m.distanceLy != null);
  const shapeSource = sourceOf((m) => m.axisRatio != null || m.positionAngle != null);
  return new CatalogObject(
    formatDesignation(rep.name),
    rep.type,
    rep.ra,
    rep.dec,
    rep.magnitude ?? pick((m) => m.magnitude),
    rep.source,
    rep.catalog,
    rep.entryId,
    rep.commonName ?? pick((m) => m.commonName),
    rep.sizeArcmin ?? pick((m) => m.sizeArcmin),
    gatherAliases(members),
    [...new Set(members.map((m) => categoryLabel(m.type)))],
    rep.distanceLy ?? pick((m) => m.distanceLy),
    {
      magnitudeBand: magnitudeSource?.magnitudeBand ?? null,
      distanceMethod: distanceSource?.distanceMethod ?? null,
      redshift: rep.redshift ?? pick((m) => m.redshift),
      morphType: rep.morphType ?? pick((m) => m.morphType),
      altName: rep.altName ?? null,
      axisRatio: shapeSource?.axisRatio ?? null,
      positionAngle: shapeSource?.positionAngle ?? null,
      flags: mergeFlags(rep, distanceSource),
    },
  );
}

/**
 * Per-pair merge radius (degrees) for two DSOs of the same kind. A floor covers
 * catalogue position jitter; for extended objects it grows with a fraction of
 * the SMALLER object's angular diameter so a big galaxy's cross-catalogue rows
 * (which can be several arcsec apart) still merge, without a large galaxy
 * swallowing a small distinct neighbour.
 *
 * A survey galaxy without a size (a GLADE+ or faint HyperLEDA row) only ever
 * gets the floor. The surveys list millions of them, so the ones that fall
 * inside a large galaxy or a compact group are other galaxies seen through
 * or beside it, not second names of it.
 *
 * @param {CatalogObject} a
 * @param {CatalogObject} b
 * @returns {number}
 */
function dsoMergeRadius(a, b) {
  const sa = a.sizeArcmin ?? 0;
  const sb = b.sizeArcmin ?? 0;
  const sizelessSurveyRow = (o, size) => size <= 0 && GALAXY_SURVEY_CATALOGS.includes(o.catalog);
  if (sizelessSurveyRow(a, sa) || sizelessSurveyRow(b, sb)) return DSO_MERGE_BASE_DEG;
  // Both sized → use the SMALLER diameter so a big galaxy cannot swallow a small
  // distinct neighbour. Only one sized (the other a sizeless SIMBAD row) → use
  // the known size, so a sizeless cross-ID still merges across catalogue jitter
  // instead of collapsing to the bare floor.
  const refArcmin = sa > 0 && sb > 0 ? Math.min(sa, sb) : Math.max(sa, sb);
  return Math.max(
    DSO_MERGE_BASE_DEG,
    DSO_MERGE_SIZE_FRACTION * (refArcmin / 60),
  );
}

/**
 * Clusters objects so each cluster is ONE physical object's cross-catalogue
 * designations. An entry joins an existing cluster only when it is the same
 * kind (`classifyType`), within `radiusFn` of a member, and its catalogue key
 * (`designationKey`) is not already present under a DIFFERENT designation — a
 * shared key with a different name means the catalogue listed two DISTINCT
 * objects, so they must stay separate. Names are compared space/case-insensitively
 * (`normalizeName`), so `"M 81"` and `"M  81"` count as the same designation.
 * Positional coincidence alone is never treated as identity.
 *
 * An entry's second designation (`altName`) counts exactly like its name. Two
 * HyperLEDA galaxies therefore never merge, whatever they are shown as: one
 * listed as `UGC 2826` and one as `PGC 3484680` both carry a PGC number, and
 * two different PGC numbers are two galaxies. The other way round, a
 * duplicate entry of a catalogue (`NGC 1269`, which repeats `NGC 1291`) names
 * the entry it repeats as its second designation and so merges with it,
 * although both names belong to the same catalogue.
 *
 * @param {CatalogObject[]} inputs
 * @param {(a: CatalogObject, b: CatalogObject) => number} radiusFn
 * @returns {CatalogObject[]} One survivor per cluster
 */
function clusterObjects(inputs, radiusFn) {
  const clusters = [];
  for (const obj of inputs) {
    const bucket = classifyType(obj.type);
    // Every designation of the entry (name, then altName) as [catalogue key, identity].
    const identities = designationsOf(obj).map((d) => [designationKey(d), normalizeName(d)]);
    let target = null;
    for (const cl of clusters) {
      if (cl.bucket !== bucket) continue;
      // An identical designation IS the same object, so merge it regardless of
      // the catalogue position gap (e.g. IC 63's local `IC0063` and SIMBAD
      // `IC 63` centres sit 19″ apart, past any size-free radius). This also
      // folds a catalogue's own duplicate entries together: the duplicate
      // names the entry it repeats as its second designation.
      const sameDesignation = identities.some(([, norm]) => cl.names.has(norm));
      if (sameDesignation) {
        target = cl;
        break;
      }
      // Same key under a DIFFERENT normalised name ⇒ two distinct objects of one
      // catalogue (two Gaia IDs, [ZBF2015] 41 vs 7) ⇒ never merge. The same
      // designation written differently (`M 81` vs `M  81`) is a duplicate and may merge.
      const conflicts = identities.some(([key, norm]) => {
        const existing = cl.keyNames.get(key);
        return existing !== undefined && existing !== norm;
      });
      if (conflicts) continue;
      // Differently named cross-catalogue designations require positional coincidence.
      if (cl.members.some((m) => separationDeg(obj, m) <= radiusFn(obj, m))) {
        target = cl;
        break;
      }
    }
    if (target) {
      target.members.push(obj);
      for (const [key, norm] of identities) {
        if (!target.keyNames.has(key)) target.keyNames.set(key, norm);
        target.names.add(norm);
      }
    } else {
      clusters.push({
        members: [obj],
        // Catalogue key → the one designation the cluster holds under it.
        keyNames: new Map(identities),
        // Every designation of every member, for the same-designation test.
        names: new Set(identities.map(([, norm]) => norm)),
        bucket,
      });
    }
  }
  return clusters.map((cl) => buildSurvivor(cl.members));
}

/**
 * Merges and deduplicates celestial objects from the local catalog and SIMBAD.
 *
 * Strategy:
 * - Stars: local catalog wins by catalog priority (Named > HIP > TYC). SIMBAD stars
 *   refine position for name-matched or spatially-nearby local entries, or add new ones.
 * - DSOs: clustered by identity — coincident, same-kind designations from DIFFERENT
 *   catalogues collapse into one object (cross-IDs); distinct objects (including two
 *   entries of the same survey) stay separate. See `clusterObjects`.
 *
 * @param {CatalogObject[]} localObjects - Objects from the local SQLite catalog
 * @param {CatalogObject[]} simbadObjects - Objects from the SIMBAD TAP service
 * @returns {CatalogObject[]} Deduplicated and merged list of celestial objects
 */
export function mergeObjects(localObjects, simbadObjects) {
  const all = [...localObjects, ...simbadObjects];
  const stars = all.filter((o) => STAR_TYPES.has(o.type));
  const dsos = all.filter((o) => !STAR_TYPES.has(o.type));

  // Cluster each population by identity. Stars and DSOs are clustered apart so
  // a foreground star never groups with the galaxy behind it; within each, only
  // coincident, same-kind, different-catalogue designations of the SAME object
  // merge — distinct objects (including two entries of one survey) stay apart.
  return [
    ...clusterObjects(dsos, dsoMergeRadius),
    ...clusterObjects(stars, () => STAR_COINCIDENCE_DEG),
  ];
}
