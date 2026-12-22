import { expect, test, type Page } from "@playwright/test";
import path from "path";
import { AstrogramMobilePage } from "./pages/astrogram-mobile.page";
import { StellarMapPage } from "./pages/stellar-map.page";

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

/**
 * Opens Stellar Map mode on the test's own fresh page and replays the
 * recorded IC 342 solve: canned backend, stored access key, upload, solve.
 * Returns once the solved objects are drawn on the map.
 */
async function openSolvedStellarMap(page: Page): Promise<StellarMapPage> {
  const stellarMap = new StellarMapPage(page);
  await stellarMap.mockAstrosolveApi(IC342_SOLVE_RESPONSE);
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
