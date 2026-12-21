import { expect, test } from "@playwright/test";
import path from "path";
import { AstroSpikePage } from "./pages/astrospike.page";
import {
  SYNTHETIC_TIFF_HEIGHT,
  SYNTHETIC_TIFF_WIDTH,
  buildSixteenBitStarfieldTiff,
} from "./utils/synthetic-tiff.util";

/** 900 x 600 synthetic star field, shared with `astrospike.spec.ts`. */
const STARFIELD_FIXTURE = path.resolve(
  __dirname,
  "fixtures/astrospike-starfield.png",
);

test.describe("AstroSpike opening images", () => {
  test("should open a 16-bit TIFF and say its exports are 8-bit", async ({
    page,
  }) => {
    const astroSpike = new AstroSpikePage(page);
    await astroSpike.navigate();

    await astroSpike.loadImageBytes({
      name: "deep-stack.tif",
      mimeType: "image/tiff",
      buffer: buildSixteenBitStarfieldTiff(),
    });

    expect(await astroSpike.waitForDetectedStars()).toBeGreaterThan(0);
    await expect(
      astroSpike.getSourceSizeNote(SYNTHETIC_TIFF_WIDTH, SYNTHETIC_TIFF_HEIGHT),
    ).toBeVisible();
    await expect(astroSpike.getBitDepthNote()).toHaveText(
      "16-bit source · exports are 8-bit",
    );
  });

  test("should not show a bit-depth note for an ordinary 8-bit image", async ({
    page,
  }) => {
    const astroSpike = new AstroSpikePage(page);
    await astroSpike.navigate();
    await astroSpike.loadImage(STARFIELD_FIXTURE);
    await astroSpike.waitForDetectedStars();

    await expect(astroSpike.getSourceSizeNote(900, 600)).toBeVisible();
    await expect(astroSpike.getBitDepthNote()).toHaveCount(0);
  });

  test("should load an image pasted onto the page", async ({ page }) => {
    const astroSpike = new AstroSpikePage(page);
    await astroSpike.navigate();
    // The studio opens on the bundled sample, which is not 900 x 600.
    await expect(astroSpike.getSourceSizeNote(900, 600)).toHaveCount(0);

    await astroSpike.pasteImageFile(STARFIELD_FIXTURE, "image/png");

    await expect(astroSpike.getSourceSizeNote(900, 600)).toBeVisible({
      timeout: 30_000,
    });
    expect(await astroSpike.waitForDetectedStars()).toBeGreaterThan(5);
  });

  test("should keep the current image when pasted text carries no image", async ({
    page,
  }) => {
    const astroSpike = new AstroSpikePage(page);
    await astroSpike.navigate();
    await astroSpike.loadImage(STARFIELD_FIXTURE);
    const detected = await astroSpike.waitForDetectedStars();

    await astroSpike.pasteText("M45 Pleiades");

    await expect(astroSpike.getSourceSizeNote(900, 600)).toBeVisible();
    await expect(astroSpike.getDropzoneHeading()).toHaveCount(0);
    await expect(astroSpike.getErrorAlert()).toHaveCount(0);
    expect(await astroSpike.waitForDetectedStars()).toBe(detected);
  });
});

test.describe("AstroSpike custom presets", () => {
  test("should offer to save a built-in preset once its look is edited", async ({
    page,
  }) => {
    const astroSpike = new AstroSpikePage(page);
    await astroSpike.navigate();
    await astroSpike.loadImage(STARFIELD_FIXTURE);
    await astroSpike.waitForDetectedStars();

    // A stock look has nothing to save.
    await expect(astroSpike.getPresetEditedTag()).toHaveCount(0);
    await expect(astroSpike.getSaveAsNewLookButton()).toHaveCount(0);

    await astroSpike.setControlValue("Length", 2);

    await expect(astroSpike.getPresetEditedTag()).toBeVisible();
    // Rendered uppercase by CSS; the user reads EDITED.
    await expect(astroSpike.getPresetEditedTag()).toHaveText(/^edited$/i);
    await expect(astroSpike.getSaveAsNewLookButton()).toBeVisible();
  });

  test("should name the card after a look saved as a new preset", async ({
    page,
  }) => {
    const astroSpike = new AstroSpikePage(page);
    await astroSpike.navigate();
    await astroSpike.loadImage(STARFIELD_FIXTURE);
    await astroSpike.waitForDetectedStars();
    await astroSpike.setControlValue("Length", 2);

    await astroSpike.saveLookAsNewPreset("Long arms");

    await expect(astroSpike.getSelectedPreset()).toContainText("Long arms");
    await expect(astroSpike.getPresetEditedTag()).toHaveCount(0);
    await expect(astroSpike.getSaveAsNewLookButton()).toHaveCount(0);
  });

  test("should keep a saved preset in the dropdown after a reload", async ({
    page,
  }) => {
    const astroSpike = new AstroSpikePage(page);
    await astroSpike.navigate();
    await astroSpike.loadImage(STARFIELD_FIXTURE);
    await astroSpike.waitForDetectedStars();
    await astroSpike.setControlValue("Length", 2);
    await astroSpike.saveLookAsNewPreset("Long arms");
    await expect(astroSpike.getSelectedPreset()).toContainText("Long arms");

    await page.reload();
    await expect(astroSpike.getSelectedPreset()).toBeVisible({
      timeout: 60_000,
    });
    await astroSpike.openPresetMenu();

    await expect(astroSpike.getSavedPresetOption("Long arms")).toBeVisible();
  });

  test("should offer Update and Save as new when a saved preset is edited, and Update clears the edit", async ({
    page,
  }) => {
    const astroSpike = new AstroSpikePage(page);
    await astroSpike.navigate();
    await astroSpike.loadImage(STARFIELD_FIXTURE);
    await astroSpike.waitForDetectedStars();
    await astroSpike.setControlValue("Length", 2);
    await astroSpike.saveLookAsNewPreset("Long arms");
    await expect(astroSpike.getSelectedPreset()).toContainText("Long arms");

    await astroSpike.setControlValue("Glow", 0.5);

    await expect(astroSpike.getPresetEditedTag()).toBeVisible();
    await expect(astroSpike.getUpdatePresetButton("Long arms")).toBeVisible();
    await expect(astroSpike.getSaveAsNewButton()).toBeVisible();
    // A saved preset is updated in place, not saved again from scratch.
    await expect(astroSpike.getSaveAsNewLookButton()).toHaveCount(0);

    await astroSpike.updatePreset("Long arms");

    await expect(astroSpike.getPresetEditedTag()).toHaveCount(0);
    await expect(astroSpike.getUpdatePresetButton("Long arms")).toHaveCount(0);
    await expect(astroSpike.getSelectedPreset()).toContainText("Long arms");
    expect(await astroSpike.getControlReadout("Glow")).toBe("0.5");
  });
});

test.describe("AstroSpike undo and redo", () => {
  test("should step a slider change back and forward with the Undo and Redo buttons", async ({
    page,
  }) => {
    const astroSpike = new AstroSpikePage(page);
    await astroSpike.navigate();
    await astroSpike.loadImage(STARFIELD_FIXTURE);
    await astroSpike.waitForDetectedStars();
    // A freshly loaded image has nothing to undo.
    await expect(astroSpike.getUndoButton()).toBeDisabled();

    await astroSpike.setControlValue("Length", 2);
    await expect(astroSpike.getControlRow("Length")).toContainText("2×");

    await astroSpike.undo();
    await expect(astroSpike.getControlRow("Length")).toContainText("1×");
    await expect(astroSpike.getRedoButton()).toBeEnabled();

    await astroSpike.redo();
    await expect(astroSpike.getControlRow("Length")).toContainText("2×");
  });

  test("should step a slider change back and forward from the keyboard", async ({
    page,
  }) => {
    const astroSpike = new AstroSpikePage(page);
    await astroSpike.navigate();
    await astroSpike.loadImage(STARFIELD_FIXTURE);
    await astroSpike.waitForDetectedStars();

    await astroSpike.setControlValue("Glow", 0.5);
    await expect(astroSpike.getControlRow("Glow")).toContainText("0.5");

    await astroSpike.undoWithKeyboard();
    await expect
      .poll(() => astroSpike.getControlReadout("Glow"))
      .toBe("0");

    await astroSpike.redoWithKeyboard();
    await expect
      .poll(() => astroSpike.getControlReadout("Glow"))
      .toBe("0.5");
  });
});

test.describe("AstroSpike hide-spikes brush", () => {
  test("should hide the spikes of stars painted over", async ({ page }) => {
    const astroSpike = new AstroSpikePage(page);
    await astroSpike.navigate();
    await astroSpike.loadImage(STARFIELD_FIXTURE);
    await astroSpike.waitForDetectedStars();
    await astroSpike.openBrush();
    await expect(astroSpike.getHiddenSpikesLine()).toHaveText("0 spikes hidden");

    await astroSpike.paintAcrossImage();

    await expect(astroSpike.getHiddenSpikesLine()).not.toHaveText(
      "0 spikes hidden",
    );
    expect(await astroSpike.getHiddenSpikeCount()).toBeGreaterThan(0);
  });

  test("should bring every hidden spike back with Clear all", async ({
    page,
  }) => {
    const astroSpike = new AstroSpikePage(page);
    await astroSpike.navigate();
    await astroSpike.loadImage(STARFIELD_FIXTURE);
    await astroSpike.waitForDetectedStars();
    await astroSpike.openBrush();
    await astroSpike.paintAcrossImage();
    await expect(astroSpike.getHiddenSpikesLine()).not.toHaveText(
      "0 spikes hidden",
    );

    await astroSpike.clearBrushAreas();

    await expect(astroSpike.getHiddenSpikesLine()).toHaveText("0 spikes hidden");
  });

  test("should leave the brush tool with Done", async ({ page }) => {
    const astroSpike = new AstroSpikePage(page);
    await astroSpike.navigate();
    await astroSpike.loadImage(STARFIELD_FIXTURE);
    await astroSpike.waitForDetectedStars();
    await astroSpike.openBrush();

    await astroSpike.finishBrushing();

    await expect(astroSpike.getBrushBar()).toHaveCount(0);
  });

  test("should leave the brush tool with Escape", async ({ page }) => {
    const astroSpike = new AstroSpikePage(page);
    await astroSpike.navigate();
    await astroSpike.loadImage(STARFIELD_FIXTURE);
    await astroSpike.waitForDetectedStars();
    await astroSpike.openBrush();

    await page.keyboard.press("Escape");

    await expect(astroSpike.getBrushBar()).toHaveCount(0);
  });
});
