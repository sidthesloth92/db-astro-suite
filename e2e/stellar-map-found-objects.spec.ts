import { expect, test, type Page } from "@playwright/test";
import path from "path";
import { AstrogramMobilePage } from "./pages/astrogram-mobile.page";
import {
  StellarMapPage,
  type AnnotationLabelStyle,
  type PageRectangle,
} from "./pages/stellar-map.page";

// Fixture image shipped with the project. The solve response below is
// replayed against it, so no real astrophoto is needed.
const ROSETTE_IMAGE = path.resolve(
  __dirname,
  "../tools/astrogram/public/assets/img/rosette.jpg",
);

// A recorded `POST /api/v1/solve` response for an IC 342 frame, in the
// `{ code, message, details }` envelope the Astrosolve server returns. It
// holds public catalogue data only: 12 galaxies (IC 342 plus eleven that only
// have a PGC survey number), 5 HD stars and 45 anonymous Gaia stars.
const IC342_SOLVE_RESPONSE = path.resolve(
  __dirname,
  "fixtures/astrosolve-ic342-solve-response.json",
);

// Objects of that frame the flows below rely on.
const CATALOGUED_GALAXY = "IC 342";
const SURVEY_ONLY_GALAXY = "PGC 13693";
const SURVEY_GALAXY_PREFIX = "PGC";
// Bright enough (mag 6.3) to pass the default magnitude limit of 7.
const BRIGHT_HD_STAR = "HD 23662";
// Too faint (mag 7.4) for the default limit: it appears once the limit is raised.
const FAINT_HD_STAR = "HD 23818";
// Every anonymous field star of the frame is a Gaia source.
const ANONYMOUS_STAR_PREFIX = "Gaia DR3";

// Colours picked in the tests, with the `rgb()` form the browser reports.
const RED = { hex: "#ff0000", rgb: "rgb(255, 0, 0)" };
const GREEN = { hex: "#00ff00", rgb: "rgb(0, 255, 0)" };

// Hand-edited variants of the recorded response, for the flows that need
// objects the IC 342 frame does not hold. Each keeps the frame's solution,
// its twelve galaxies and its five HD stars, leaves out the 45 Gaia field
// stars (they are off by default), and adds or edits a few catalogue objects.
// They are test data, not a record of the sky: the magnitudes given to PGC
// galaxies are made up, and an object that is not really in this field is
// given a place inside the frame.

// Three of the survey galaxies carry a magnitude: 13, 15 and 17.
const GALAXY_MAGNITUDES_SOLVE_RESPONSE = path.resolve(
  __dirname,
  "fixtures/astrosolve-ic342-galaxy-magnitudes-solve-response.json",
);
const MAGNITUDE_13_GALAXY = "PGC 166861";
const MAGNITUDE_15_GALAXY = "PGC 13693";
const MAGNITUDE_17_GALAXY = "PGC 166077";
// Like most survey galaxies of the frame, this one has no known magnitude.
const NO_MAGNITUDE_GALAXY = "PGC 166074";
// IC 342 (9.68) and the three above: every galaxy that has a magnitude.
const GALAXIES_WITH_A_MAGNITUDE = 4;

// Three nebulae of the Lynds catalogues and one Abell galaxy cluster are
// added: two nebulae known only by their number (catalogue LDN, type DNe,
// and catalogue LBN, type RNe), and LDN 1235, which has a common name.
const NEBULAE_AND_CLUSTER_SOLVE_RESPONSE = path.resolve(
  __dirname,
  "fixtures/astrosolve-ic342-nebulae-and-cluster-solve-response.json",
);
const UNNAMED_DARK_NEBULA = "LDN 1360";
const UNNAMED_BRIGHT_NEBULA = "LBN 654";
const NAMED_LYNDS_NEBULA = "Dark Shark Nebula";
const NAMED_LYNDS_NEBULA_NUMBER = "LDN 1235";
const GALAXY_CLUSTER = "Abell 426";

// Two catalogue entries of one sky object are added, both carrying the
// common name "Heart Nebula": the cluster IC 1805 (60 arcmin) and the nebula
// Sh2 190 (150 arcmin). The smaller one comes first in the response, so the
// order of the list cannot be what decides which one keeps the name.
const SHARED_COMMON_NAME_SOLVE_RESPONSE = path.resolve(
  __dirname,
  "fixtures/astrosolve-ic342-shared-common-name-solve-response.json",
);
const SHARED_COMMON_NAME = "Heart Nebula";
const LARGER_SHARER_DESIGNATION = "Sh2 190";
const SMALLER_SHARER_DESIGNATION = "IC 1805";

// PGC 166076 is moved to about 9 arcseconds from PGC 165371, which is two or
// three pixels of the picture: two small galaxies almost on top of each other.
const CLOSE_PAIR_SOLVE_RESPONSE = path.resolve(
  __dirname,
  "fixtures/astrosolve-ic342-close-pair-solve-response.json",
);
const CLOSE_PAIR = ["PGC 165371", "PGC 166076"] as const;
// Atlas is the label style a fresh map starts in: these are the others.
const OTHER_LABEL_STYLES: readonly AnnotationLabelStyle[] = [
  "minimal",
  "callout",
  "signal",
  "tag",
];

/** Whether two rectangles share any area. Two that only touch along an edge do not. */
function rectanglesIntersect(a: PageRectangle, b: PageRectangle): boolean {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

/**
 * Opens Stellar Map mode on the test's own fresh page and replays a solve:
 * canned backend, stored access key, upload, solve. The recorded IC 342
 * response is replayed unless `solveResponseFile` names one of its variants.
 * Returns once the solved objects are drawn on the map.
 */
async function openSolvedStellarMap(
  page: Page,
  solveResponseFile: string = IC342_SOLVE_RESPONSE,
): Promise<StellarMapPage> {
  const stellarMap = new StellarMapPage(page);
  await stellarMap.mockAstrosolveApi(solveResponseFile);
  await stellarMap.storeAccessKey("e2e-access-key");
  await stellarMap.navigate();
  await stellarMap.switchToStellarMapMode();
  await stellarMap.uploadImage(ROSETTE_IMAGE);
  await stellarMap.solveUploadedImage();
  return stellarMap;
}

/**
 * What a user sees on the Stellar Map after a plate solve: which found
 * objects are drawn by default, how the star and "Named objects only"
 * filters change that, and how objects are coloured per type.
 *
 * The solve is replayed from a recorded response through network
 * interception, so these flows need neither the Astrosolve backend nor a
 * real access key. Every test uploads and solves on its own fresh page.
 *
 * This block runs on the desktop shell, where the filters and the selected
 * object are edited in the inspector beside the map.
 */
test.describe("Stellar Map found objects", () => {
  // The desktop artboard the other desktop astrogram specs run at.
  test.use({ viewport: { width: 1400, height: 900 } });

  let stellarMap: StellarMapPage;

  test.beforeEach(async ({ page }) => {
    stellarMap = await openSolvedStellarMap(page);
  });

  test.describe("default view", () => {
    test("should show galaxies that only have a survey number, and no anonymous stars", async () => {
      // The catalogued target and a galaxy with no Messier/NGC/IC name are
      // both labelled without touching any filter.
      await expect(
        stellarMap.getAnnotationLabel(CATALOGUED_GALAXY),
      ).toBeVisible();
      await expect(
        stellarMap.getAnnotationLabel(SURVEY_ONLY_GALAXY),
      ).toBeVisible();

      // Anonymous field stars stay off the map: no mark, and no label.
      expect(await stellarMap.countAnonymousStarMarks()).toBe(0);
      await expect(
        stellarMap.getAnnotationLabelsContaining(ANONYMOUS_STAR_PREFIX),
      ).toHaveCount(0);
    });
  });

  test.describe("star filters", () => {
    test("should add unlabelled field star marks when Unnamed Survey Stars is on and the magnitude limit is raised", async () => {
      const markersBefore = await stellarMap.countMarkers();

      // No field star of this frame is brighter than the default magnitude
      // limit, so the toggle alone changes nothing yet: the limit has to
      // come up as well.
      await stellarMap.toggleAnnotationFilter("Unnamed Survey Stars");
      await stellarMap.raiseMaxStarMagnitudeToMaximum();

      await expect
        .poll(() => stellarMap.countAnonymousStarMarks())
        .toBeGreaterThan(0);
      await expect
        .poll(() => stellarMap.countMarkers())
        .toBeGreaterThan(markersBefore);
      // Field stars are bare marks: their survey designations are not drawn.
      await expect(
        stellarMap.getAnnotationLabelsContaining(ANONYMOUS_STAR_PREFIX),
      ).toHaveCount(0);
    });

    test("should label field stars once Show labels beside Unnamed Survey Stars is clicked", async () => {
      // The button is only offered while field stars are on the map.
      await expect(stellarMap.getFieldStarLabelsButton("Show")).toHaveCount(0);

      await stellarMap.toggleAnnotationFilter("Unnamed Survey Stars");
      await stellarMap.raiseMaxStarMagnitudeToMaximum();
      await expect
        .poll(() => stellarMap.countAnonymousStarMarks())
        .toBeGreaterThan(0);
      const marks = await stellarMap.countAnonymousStarMarks();

      await stellarMap.showFieldStarLabels();

      // Every field star mark now carries its survey designation, and the
      // button offers the way back.
      await expect(
        stellarMap.getAnnotationLabelsContaining(ANONYMOUS_STAR_PREFIX),
      ).toHaveCount(marks);
      await expect(stellarMap.getFieldStarLabelsButton("Hide")).toBeVisible();
    });

    test("should keep field stars off the map at any magnitude until Unnamed Survey Stars is turned on", async () => {
      await expect(stellarMap.getAnnotationLabel(FAINT_HD_STAR)).toHaveCount(0);

      await stellarMap.raiseMaxStarMagnitudeToMaximum();

      // The raised limit took effect: a fainter catalogued star came in.
      await expect(stellarMap.getAnnotationLabel(FAINT_HD_STAR)).toBeVisible();
      // But the far more numerous anonymous stars did not.
      expect(await stellarMap.countAnonymousStarMarks()).toBe(0);
      await expect(
        stellarMap.getAnnotationLabelsContaining(ANONYMOUS_STAR_PREFIX),
      ).toHaveCount(0);
    });
  });

  test.describe("Named objects only", () => {
    test("should hide galaxies that only have a survey number and keep catalogued ones", async () => {
      await expect(
        stellarMap.getAnnotationLabel(SURVEY_ONLY_GALAXY),
      ).toBeVisible();
      await expect(stellarMap.getAnnotationLabel(BRIGHT_HD_STAR)).toBeVisible();

      await stellarMap.toggleAnnotationFilter("Named objects only");

      await expect(
        stellarMap.getAnnotationLabelsContaining(SURVEY_GALAXY_PREFIX),
      ).toHaveCount(0);
      await expect(
        stellarMap.getAnnotationLabel(CATALOGUED_GALAXY),
      ).toBeVisible();
      // The star that was on the map before the toggle is still there.
      await expect(stellarMap.getAnnotationLabel(BRIGHT_HD_STAR)).toBeVisible();
    });

    test("should leave every star on the map, anonymous field stars included", async () => {
      // Bring in every star of the frame first: the anonymous ones are
      // exactly what a "named only" rule would drop if it applied to stars.
      await stellarMap.toggleAnnotationFilter("Unnamed Survey Stars");
      await stellarMap.raiseMaxStarMagnitudeToMaximum();
      await expect
        .poll(() => stellarMap.countAnonymousStarMarks())
        .toBeGreaterThan(0);
      const starsBefore = await stellarMap.countMarkers("star");
      const anonymousStarsBefore = await stellarMap.countAnonymousStarMarks();

      await stellarMap.toggleAnnotationFilter("Named objects only");

      // The toggle took effect on the deep-sky objects...
      await expect(
        stellarMap.getAnnotationLabelsContaining(SURVEY_GALAXY_PREFIX),
      ).toHaveCount(0);
      // ...and left the stars alone.
      expect(await stellarMap.countMarkers("star")).toBe(starsBefore);
      expect(await stellarMap.countAnonymousStarMarks()).toBe(
        anonymousStarsBefore,
      );
    });
  });

  test.describe("type colours", () => {
    test('should recolour every galaxy from the Galaxies swatch and restore the default with "Reset type colors"', async () => {
      // Defaults come from the theme, so they are read rather than assumed.
      const defaultRingColors = await stellarMap.getRingColors("galaxy");
      const defaultLabelColors = await stellarMap.getLabelColors("galaxy");
      const starRingColors = await stellarMap.getRingColors("star");
      // Every galaxy starts on one shared type colour, which is not the
      // colour about to be picked, and a star is on the map to compare with.
      expect(defaultRingColors).toHaveLength(1);
      expect(defaultRingColors).not.toEqual([RED.rgb]);
      expect(starRingColors).toHaveLength(1);

      await stellarMap.setTypeColor("galaxies", RED.hex);

      await expect
        .poll(() => stellarMap.getRingColors("galaxy"))
        .toEqual([RED.rgb]);
      await expect
        .poll(() => stellarMap.getLabelColors("galaxy"))
        .toEqual([RED.rgb]);
      await expect(stellarMap.getTypeColorSwatch("galaxies")).toHaveValue(
        RED.hex,
      );
      // Another object type keeps its own colour.
      expect(await stellarMap.getRingColors("star")).toEqual(starRingColors);

      await stellarMap.resetTypeColors();

      await expect
        .poll(() => stellarMap.getRingColors("galaxy"))
        .toEqual(defaultRingColors);
      await expect
        .poll(() => stellarMap.getLabelColors("galaxy"))
        .toEqual(defaultLabelColors);
    });

    test('should recolour only the selected galaxy until "Apply to all galaxies" recolours the rest', async () => {
      const [galaxyTypeColor] = await stellarMap.getRingColors("galaxy");
      const galaxyLabelColors = await stellarMap.getLabelColors("galaxy");
      const starRingColors = await stellarMap.getRingColors("star");
      const galaxyCount = await stellarMap.countMarkers("galaxy");
      expect(galaxyCount).toBeGreaterThan(1);
      expect(galaxyTypeColor).not.toBe(GREEN.rgb);

      await stellarMap.selectAnnotation(SURVEY_ONLY_GALAXY);
      await expect(stellarMap.getSelectedAnnotationLabelInput()).toHaveValue(
        SURVEY_ONLY_GALAXY,
      );
      // Nothing to hand to the other galaxies while it follows its type.
      await expect(stellarMap.getApplyToAllButtons("galaxies")).toHaveCount(0);

      await stellarMap.setSelectedAnnotationCircleColor(GREEN.hex);

      // Only the selected galaxy takes the colour...
      await expect(
        stellarMap.getAnnotationMarker(SURVEY_ONLY_GALAXY),
      ).toHaveCSS("border-top-color", GREEN.rgb);
      await expect
        .poll(() => stellarMap.countMarkersWithRingColor("galaxy", GREEN.rgb))
        .toBe(1);
      // ...every other galaxy stays on the type colour.
      await expect(
        stellarMap.getAnnotationMarker(CATALOGUED_GALAXY),
      ).toHaveCSS("border-top-color", galaxyTypeColor);
      expect(
        await stellarMap.countMarkersWithRingColor("galaxy", galaxyTypeColor),
      ).toBe(galaxyCount - 1);
      await expect(stellarMap.getApplyToAllButtons("galaxies")).toHaveCount(1);

      await stellarMap.applySelectedCircleColorToAll("galaxies");

      // Now the whole type has it...
      await expect
        .poll(() => stellarMap.getRingColors("galaxy"))
        .toEqual([GREEN.rgb]);
      // ...and the selected galaxy follows its type again: the action and
      // the revert chip of its own colour are both gone.
      await expect(stellarMap.getApplyToAllButtons("galaxies")).toHaveCount(0);
      await expect(stellarMap.getUseTypeColorButtons()).toHaveCount(0);
      // Only the circle colour of galaxies changed.
      expect(await stellarMap.getLabelColors("galaxy")).toEqual(
        galaxyLabelColors,
      );
      expect(await stellarMap.getRingColors("star")).toEqual(starRingColors);
    });
  });

  test.describe("Use one color", () => {
    test("should draw every object type in the colours of the Style panel while it is on, and bring the type colours back when it is switched off", async () => {
      const galaxyRingColors = await stellarMap.getRingColors("galaxy");
      const galaxyLabelColors = await stellarMap.getLabelColors("galaxy");
      const starRingColors = await stellarMap.getRingColors("star");
      const starLabelColors = await stellarMap.getLabelColors("star");
      // Galaxies and stars start on two different type colours, so drawing
      // both in one colour is a change that shows.
      expect(galaxyRingColors).toHaveLength(1);
      expect(starRingColors).toHaveLength(1);
      expect(galaxyRingColors).not.toEqual(starRingColors);
      const styleColors = await stellarMap.readAnnotationStyleColors();
      await expect(stellarMap.getUseOneColorButton()).toHaveAttribute(
        "aria-pressed",
        "false",
      );

      await stellarMap.toggleUseOneColor();

      await expect(stellarMap.getUseOneColorButton()).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      await expect
        .poll(() => stellarMap.getRingColors("galaxy"))
        .toEqual([styleColors.circle]);
      await expect
        .poll(() => stellarMap.getRingColors("star"))
        .toEqual([styleColors.circle]);
      await expect
        .poll(() => stellarMap.getLabelColors("galaxy"))
        .toEqual([styleColors.label]);
      await expect
        .poll(() => stellarMap.getLabelColors("star"))
        .toEqual([styleColors.label]);

      await stellarMap.toggleUseOneColor();

      await expect(stellarMap.getUseOneColorButton()).toHaveAttribute(
        "aria-pressed",
        "false",
      );
      await expect
        .poll(() => stellarMap.getRingColors("galaxy"))
        .toEqual(galaxyRingColors);
      await expect
        .poll(() => stellarMap.getRingColors("star"))
        .toEqual(starRingColors);
      await expect
        .poll(() => stellarMap.getLabelColors("galaxy"))
        .toEqual(galaxyLabelColors);
      await expect
        .poll(() => stellarMap.getLabelColors("star"))
        .toEqual(starLabelColors);
    });

    test("should bring back a type colour that was changed before it was switched on", async () => {
      const starRingColors = await stellarMap.getRingColors("star");
      const styleColors = await stellarMap.readAnnotationStyleColors();
      // The colour about to be picked is not the one colour of the Style
      // panel, so the two states of the toggle can be told apart.
      expect(styleColors.circle).not.toBe(RED.rgb);
      await stellarMap.setTypeColor("galaxies", RED.hex);
      await expect
        .poll(() => stellarMap.getRingColors("galaxy"))
        .toEqual([RED.rgb]);

      await stellarMap.toggleUseOneColor();

      // On: the galaxies give up the picked colour for the one colour.
      await expect(stellarMap.getUseOneColorButton()).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      await expect
        .poll(() => stellarMap.getRingColors("galaxy"))
        .toEqual([styleColors.circle]);

      await stellarMap.toggleUseOneColor();

      // Off: the picked colour is back, not the default galaxy colour.
      await expect(stellarMap.getUseOneColorButton()).toHaveAttribute(
        "aria-pressed",
        "false",
      );
      await expect
        .poll(() => stellarMap.getRingColors("galaxy"))
        .toEqual([RED.rgb]);
      await expect
        .poll(() => stellarMap.getLabelColors("galaxy"))
        .toEqual([RED.rgb]);
      await expect(stellarMap.getTypeColorSwatch("galaxies")).toHaveValue(
        RED.hex,
      );
      expect(await stellarMap.getRingColors("star")).toEqual(starRingColors);
    });

    test('should give every type its original colour again and switch off when "Reset type colors" is clicked', async () => {
      const galaxyRingColors = await stellarMap.getRingColors("galaxy");
      const galaxyLabelColors = await stellarMap.getLabelColors("galaxy");
      const starRingColors = await stellarMap.getRingColors("star");
      expect(galaxyRingColors).not.toEqual([RED.rgb]);
      // A type colour of the user's own, then the one colour on top of it.
      await stellarMap.setTypeColor("galaxies", RED.hex);
      await expect
        .poll(() => stellarMap.getRingColors("galaxy"))
        .toEqual([RED.rgb]);
      await stellarMap.toggleUseOneColor();
      await expect(stellarMap.getUseOneColorButton()).toHaveAttribute(
        "aria-pressed",
        "true",
      );

      await stellarMap.resetTypeColors();

      // The toggle is off, and the colours are the original ones: neither
      // the one colour nor the colour the user picked.
      await expect(stellarMap.getUseOneColorButton()).toHaveAttribute(
        "aria-pressed",
        "false",
      );
      await expect
        .poll(() => stellarMap.getRingColors("galaxy"))
        .toEqual(galaxyRingColors);
      await expect
        .poll(() => stellarMap.getLabelColors("galaxy"))
        .toEqual(galaxyLabelColors);
      await expect
        .poll(() => stellarMap.getRingColors("star"))
        .toEqual(starRingColors);
    });
  });
});

/**
 * Flows that need objects the recorded IC 342 frame does not hold: galaxies
 * with a magnitude, Lynds nebulae, a galaxy cluster, two objects that share a
 * common name, and two galaxies almost on top of each other. Each group
 * replays its own hand-edited variant of the recorded response (see the
 * fixture constants above), again on the desktop shell.
 */
test.describe("Stellar Map found objects in edited frames", () => {
  test.use({ viewport: { width: 1400, height: 900 } });

  let stellarMap: StellarMapPage;

  test.describe("Deep-sky max magnitude", () => {
    test.beforeEach(async ({ page }) => {
      stellarMap = await openSolvedStellarMap(
        page,
        GALAXY_MAGNITUDES_SOLVE_RESPONSE,
      );
    });

    test("should start at All, its top stop, and draw every galaxy of the frame however faint", async () => {
      const slider = stellarMap.getDeepSkyMagnitudeSlider();
      // A slider from 0 to 24 in half-magnitude steps, resting on its top stop.
      await expect(slider).toHaveAttribute("min", "0");
      await expect(slider).toHaveAttribute("max", "24");
      await expect(slider).toHaveAttribute("step", "0.5");
      await expect(slider).toHaveValue("24");
      await expect(stellarMap.getMagnitudeReadout("All")).toBeVisible();

      for (const galaxy of [
        CATALOGUED_GALAXY,
        MAGNITUDE_13_GALAXY,
        MAGNITUDE_15_GALAXY,
        MAGNITUDE_17_GALAXY,
        NO_MAGNITUDE_GALAXY,
      ]) {
        await expect(stellarMap.getAnnotationLabel(galaxy)).toBeVisible();
      }
    });

    test("should hide the galaxies fainter than the limit as it is lowered, and bring them back at All", async () => {
      const allGalaxies = await stellarMap.countMarkers("galaxy");

      // 15: the magnitude 17 galaxy is fainter and goes. The one that is
      // exactly at the limit is not fainter, so it stays.
      await stellarMap.setMaxDeepSkyMagnitude(15);
      await expect(
        stellarMap.getAnnotationLabel(MAGNITUDE_17_GALAXY),
      ).toHaveCount(0);
      await expect(stellarMap.getMagnitudeReadout("15.0")).toBeVisible();
      await expect(
        stellarMap.getAnnotationLabel(MAGNITUDE_15_GALAXY),
      ).toBeVisible();
      expect(await stellarMap.countMarkers("galaxy")).toBe(allGalaxies - 1);

      // Half a magnitude lower, that one goes too.
      await stellarMap.setMaxDeepSkyMagnitude(14.5);
      await expect(
        stellarMap.getAnnotationLabel(MAGNITUDE_15_GALAXY),
      ).toHaveCount(0);
      await expect(
        stellarMap.getAnnotationLabel(MAGNITUDE_13_GALAXY),
      ).toBeVisible();
      expect(await stellarMap.countMarkers("galaxy")).toBe(allGalaxies - 2);

      // 12: only IC 342 (9.68) is left of the galaxies that have a magnitude.
      await stellarMap.setMaxDeepSkyMagnitude(12);
      await expect(
        stellarMap.getAnnotationLabel(MAGNITUDE_13_GALAXY),
      ).toHaveCount(0);
      await expect(
        stellarMap.getAnnotationLabel(CATALOGUED_GALAXY),
      ).toBeVisible();
      expect(await stellarMap.countMarkers("galaxy")).toBe(allGalaxies - 3);

      await stellarMap.raiseMaxDeepSkyMagnitudeToAll();

      await expect(
        stellarMap.getAnnotationLabel(MAGNITUDE_17_GALAXY),
      ).toBeVisible();
      await expect(stellarMap.getMagnitudeReadout("All")).toBeVisible();
      expect(await stellarMap.countMarkers("galaxy")).toBe(allGalaxies);
    });

    test("should keep the galaxies that have no known magnitude at the brightest limit", async () => {
      const allGalaxies = await stellarMap.countMarkers("galaxy");

      await stellarMap.setMaxDeepSkyMagnitude(0);

      // Every galaxy with a magnitude is fainter than 0, IC 342 included.
      for (const galaxy of [
        CATALOGUED_GALAXY,
        MAGNITUDE_13_GALAXY,
        MAGNITUDE_15_GALAXY,
        MAGNITUDE_17_GALAXY,
      ]) {
        await expect(stellarMap.getAnnotationLabel(galaxy)).toHaveCount(0);
      }
      // The ones that cannot be judged are all still there.
      await expect(
        stellarMap.getAnnotationLabel(NO_MAGNITUDE_GALAXY),
      ).toBeVisible();
      expect(await stellarMap.countMarkers("galaxy")).toBe(
        allGalaxies - GALAXIES_WITH_A_MAGNITUDE,
      );
    });

    test("should leave the stars on the map at any deep-sky limit", async () => {
      // Bring in the fainter HD star as well: two stars, of magnitude 6.3
      // and 7.4, both far fainter than the limit about to be set.
      await stellarMap.raiseMaxStarMagnitudeToMaximum();
      await expect(stellarMap.getAnnotationLabel(FAINT_HD_STAR)).toBeVisible();
      const starsBefore = await stellarMap.countMarkers("star");
      expect(starsBefore).toBeGreaterThan(1);

      await stellarMap.setMaxDeepSkyMagnitude(0);

      // The limit took effect on the galaxies...
      await expect(
        stellarMap.getAnnotationLabel(CATALOGUED_GALAXY),
      ).toHaveCount(0);
      // ...and left the stars alone.
      await expect(stellarMap.getAnnotationLabel(BRIGHT_HD_STAR)).toBeVisible();
      await expect(stellarMap.getAnnotationLabel(FAINT_HD_STAR)).toBeVisible();
      expect(await stellarMap.countMarkers("star")).toBe(starsBefore);
    });
  });

  test.describe("LDN / LBN", () => {
    test.beforeEach(async ({ page }) => {
      stellarMap = await openSolvedStellarMap(
        page,
        NEBULAE_AND_CLUSTER_SOLVE_RESPONSE,
      );
    });

    test("should keep nebulae known only by a Lynds number off the map until LDN / LBN is switched on", async () => {
      const tile = stellarMap.getAnnotationFilterTile("LDN / LBN");
      await expect(tile).toHaveAttribute("aria-pressed", "false");
      await expect(
        stellarMap.getAnnotationLabel(UNNAMED_DARK_NEBULA),
      ).toHaveCount(0);
      await expect(
        stellarMap.getAnnotationLabel(UNNAMED_BRIGHT_NEBULA),
      ).toHaveCount(0);
      const nebulaeBefore = await stellarMap.countMarkers("nebula");

      await stellarMap.toggleAnnotationFilter("LDN / LBN");

      await expect(tile).toHaveAttribute("aria-pressed", "true");
      await expect(
        stellarMap.getAnnotationLabel(UNNAMED_DARK_NEBULA),
      ).toBeVisible();
      await expect(
        stellarMap.getAnnotationLabel(UNNAMED_BRIGHT_NEBULA),
      ).toBeVisible();
      expect(await stellarMap.countMarkers("nebula")).toBe(nebulaeBefore + 2);

      await stellarMap.toggleAnnotationFilter("LDN / LBN");

      await expect(tile).toHaveAttribute("aria-pressed", "false");
      await expect(
        stellarMap.getAnnotationLabel(UNNAMED_DARK_NEBULA),
      ).toHaveCount(0);
      await expect(
        stellarMap.getAnnotationLabel(UNNAMED_BRIGHT_NEBULA),
      ).toHaveCount(0);
    });

    test("should draw a Lynds nebula that has a common name from the start, under that name", async () => {
      await expect(
        stellarMap.getAnnotationFilterTile("LDN / LBN"),
      ).toHaveAttribute("aria-pressed", "false");

      await expect(
        stellarMap.getAnnotationLabel(NAMED_LYNDS_NEBULA),
      ).toBeVisible();
      expect(await stellarMap.getAnnotationKind(NAMED_LYNDS_NEBULA)).toBe(
        "nebula",
      );
      // It is drawn once, by its name: its Lynds number is not a label.
      await expect(
        stellarMap.getAnnotationLabel(NAMED_LYNDS_NEBULA_NUMBER),
      ).toHaveCount(0);
      expect(await stellarMap.countMarkers("nebula")).toBe(1);
    });
  });

  test.describe("filter tiles", () => {
    test.beforeEach(async ({ page }) => {
      stellarMap = await openSolvedStellarMap(
        page,
        NEBULAE_AND_CLUSTER_SOLVE_RESPONSE,
      );
    });

    test("should hide the galaxy cluster when Galaxy Clusters is switched off, and draw it again when it is switched back on", async () => {
      const tile = stellarMap.getAnnotationFilterTile("Galaxy Clusters");
      await expect(tile).toHaveAttribute("aria-pressed", "true");
      await expect(stellarMap.getAnnotationLabel(GALAXY_CLUSTER)).toBeVisible();
      expect(await stellarMap.getAnnotationKind(GALAXY_CLUSTER)).toBe(
        "galaxy-cluster",
      );
      const galaxiesBefore = await stellarMap.countMarkers("galaxy");

      await stellarMap.toggleAnnotationFilter("Galaxy Clusters");

      await expect(tile).toHaveAttribute("aria-pressed", "false");
      await expect(stellarMap.getAnnotationLabel(GALAXY_CLUSTER)).toHaveCount(
        0,
      );
      expect(await stellarMap.countMarkers("galaxy-cluster")).toBe(0);
      // Galaxies have a tile of their own: they stay.
      expect(await stellarMap.countMarkers("galaxy")).toBe(galaxiesBefore);

      await stellarMap.toggleAnnotationFilter("Galaxy Clusters");

      await expect(tile).toHaveAttribute("aria-pressed", "true");
      await expect(stellarMap.getAnnotationLabel(GALAXY_CLUSTER)).toBeVisible();
    });

    test("should list Unnamed Survey Stars under Stars, LDN / LBN under Catalogs and Galaxy Clusters under Object types", async () => {
      expect(
        await stellarMap.getSectionOfAnnotationFilter("Unnamed Survey Stars"),
      ).toBe("Stars");
      expect(await stellarMap.getSectionOfAnnotationFilter("LDN / LBN")).toBe(
        "Catalogs",
      );
      expect(
        await stellarMap.getSectionOfAnnotationFilter("Galaxy Clusters"),
      ).toBe("Object types");
    });
  });

  test.describe("a common name shared by two objects", () => {
    test.beforeEach(async ({ page }) => {
      stellarMap = await openSolvedStellarMap(
        page,
        SHARED_COMMON_NAME_SOLVE_RESPONSE,
      );
    });

    test("should draw the name once, on the larger object, and label the other one with its designation", async () => {
      // One label reads "Heart Nebula", and it is the nebula's (150 arcmin).
      await expect(
        stellarMap.getAnnotationLabelsContaining(SHARED_COMMON_NAME),
      ).toHaveCount(1);
      expect(await stellarMap.getAnnotationKind(SHARED_COMMON_NAME)).toBe(
        "nebula",
      );
      await expect(
        stellarMap.getAnnotationLabel(LARGER_SHARER_DESIGNATION),
      ).toHaveCount(0);

      // The cluster (60 arcmin) is still drawn, under its own designation.
      await expect(
        stellarMap.getAnnotationLabel(SMALLER_SHARER_DESIGNATION),
      ).toHaveCount(1);
      await expect(
        stellarMap.getAnnotationLabel(SMALLER_SHARER_DESIGNATION),
      ).toBeVisible();
      expect(
        await stellarMap.getAnnotationKind(SMALLER_SHARER_DESIGNATION),
      ).toBe("open-cluster");
    });
  });

  test.describe("labels of two objects almost on top of each other", () => {
    test.beforeEach(async ({ page }) => {
      stellarMap = await openSolvedStellarMap(page, CLOSE_PAIR_SOLVE_RESPONSE);
    });

    /** Asserts that both labels of the close pair are drawn and share no area. */
    async function expectClosePairLabelsApart(): Promise<void> {
      const first = await stellarMap.getAnnotationLabelBox(CLOSE_PAIR[0]);
      const second = await stellarMap.getAnnotationLabelBox(CLOSE_PAIR[1]);
      for (const box of [first, second]) {
        expect(box.width).toBeGreaterThan(0);
        expect(box.height).toBeGreaterThan(0);
      }
      expect(
        rectanglesIntersect(first, second),
        `The labels overlap: ${JSON.stringify({ first, second })}`,
      ).toBe(false);
    }

    test("should keep the two labels clear of each other in the default label style", async () => {
      // The two galaxies really are on top of each other: their markers overlap.
      const firstMarker = await stellarMap.getAnnotationMarkerBox(CLOSE_PAIR[0]);
      const secondMarker = await stellarMap.getAnnotationMarkerBox(
        CLOSE_PAIR[1],
      );
      expect(rectanglesIntersect(firstMarker, secondMarker)).toBe(true);

      await expectClosePairLabelsApart();
    });

    for (const style of OTHER_LABEL_STYLES) {
      test(`should keep the two labels clear of each other in the ${style} label style`, async () => {
        await stellarMap.openAnnotationStylePanel();

        await stellarMap.chooseLabelStyle(style);

        await expectClosePairLabelsApart();
      });
    }
  });
});

/**
 * The same defaults and the "Named objects only" filter on the mobile shell,
 * where the filters live in a bottom sheet opened from the bottom nav. The
 * colour flows are covered on desktop only: they exercise the same panels.
 */
test.describe("Stellar Map found objects on mobile", () => {
  // The mobile artboard the other mobile astrogram specs run at.
  test.use({ viewport: { width: 390, height: 844 } });

  test("should show survey-only galaxies by default and hide them from the Filters sheet", async ({
    page,
  }) => {
    const stellarMap = await openSolvedStellarMap(page);
    const mobileShell = new AstrogramMobilePage(page);
    await expect(mobileShell.getMobileShellMount()).toBeVisible();

    await expect(
      stellarMap.getAnnotationLabel(SURVEY_ONLY_GALAXY),
    ).toBeVisible();
    expect(await stellarMap.countAnonymousStarMarks()).toBe(0);
    await expect(
      stellarMap.getAnnotationLabelsContaining(ANONYMOUS_STAR_PREFIX),
    ).toHaveCount(0);

    await mobileShell.tapBottomNavItem("Filters");
    await mobileShell.expectSheetExpanded();
    await stellarMap.toggleAnnotationFilter("Named objects only");

    await expect(
      stellarMap.getAnnotationLabelsContaining(SURVEY_GALAXY_PREFIX),
    ).toHaveCount(0);
    await expect(stellarMap.getAnnotationLabel(CATALOGUED_GALAXY)).toBeVisible();
  });
});
