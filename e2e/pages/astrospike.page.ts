import { Locator, Page, expect } from "@playwright/test";
import { readFileSync } from "fs";
import path from "path";

/**
 * Slider labels rendered by the AstroSpike controls pane. Values map 1:1 to the
 * `label` property in `controls.constants.ts → CONTROLS`, so tests stay
 * decoupled from the underlying control key strings.
 */
export type AstroSpikeControlLabel =
  | "Star magnitude"
  | "Length"
  | "Chroma"
  | "Glow"
  | "Mist"
  | "Brightness"
  | "Rotation";

/** Preset card names, matching `spike-presets.constants.ts`. */
export type AstroSpikePresetName = "Subtle" | "Classic" | "JWST" | "Diffusion";

/**
 * Page Object for AstroSpike — the client-side diffraction-spike studio
 * (dropzone, canvas stage, controls pane, export).
 *
 * Locators are semantic throughout. The two CSS fallbacks (the canvases and the
 * star-count pill) are documented inline: canvases expose no ARIA role, and the
 * pill is a presentational badge with no landmark of its own.
 */
export class AstroSpikePage {
  /** Section landmark for the controls pane. */
  private readonly controlPanel: Locator;
  /** Hidden file input behind the dropzone's "Select image" button. */
  private readonly fileInput: Locator;
  /** Dropzone headline — present only while no image is loaded. */
  private readonly dropzoneHeading: Locator;
  /** Privacy reassurance line inside the dropzone. */
  private readonly privacyNote: Locator;
  /** Preset dropdown trigger, naming the active preset. */
  private readonly presetTrigger: Locator;
  /** Spike-arm count toggle (4 / 6). */
  private readonly armsTabs: Locator;

  constructor(private readonly page: Page) {
    this.controlPanel = this.page.getByRole("region", {
      name: "AstroSpike controls",
    });
    this.fileInput = this.page.getByTestId("file-input");
    this.dropzoneHeading = this.page.getByText("Drop your astrophoto here");
    this.privacyNote = this.page.getByText(
      "your image never leaves your browser",
    );
    this.presetTrigger = this.page.locator("button.preset-trigger");
    this.armsTabs = this.page.getByRole("tablist");
  }

  /**
   * Navigates to AstroSpike and waits for the studio to render. The app loads
   * the bundled Pleiades sample on startup, so "ready" is the controls pane
   * appearing — the dropzone only exists after the loaded image is removed.
   */
  async navigate(): Promise<void> {
    await this.page.goto("http://localhost:4202/astrospike/");
    await expect(this.controlPanel).toBeVisible({ timeout: 60_000 });
  }

  /** Locator for the dropzone headline — visible only before an image loads. */
  getDropzoneHeading(): Locator {
    return this.dropzoneHeading;
  }

  /** Locator for the "never leaves your browser" privacy line. */
  getPrivacyNote(): Locator {
    return this.privacyNote;
  }

  /**
   * Loads an image through the dropzone's file input. The studio opens with
   * the bundled sample already in place, so whatever is loaded is removed
   * first to bring the dropzone (and its input) back.
   */
  async loadImage(absolutePath: string): Promise<void> {
    if ((await this.fileInput.count()) === 0) {
      await this.clearImage();
    }
    await this.fileInput.waitFor({ state: "attached" });
    await this.fileInput.setInputFiles(absolutePath);
  }

  /**
   * Waits until star detection has finished and reports how many stars were
   * found. Detection is asynchronous, so this polls the stage pill until it
   * shows a non-zero count rather than trusting the first render.
   */
  async waitForDetectedStars(timeout = 60_000): Promise<number> {
    // The transient detection badge reports progress and then clears; the
    // standing figure is the Star magnitude readout's total, so that is what a
    // test should wait on.
    const total = this.getControlRow("Star magnitude").locator(".row-total");
    await expect(total).toContainText(/of [1-9]\d*/, { timeout });
    const text = (await total.innerText()).trim();
    const match = text.match(/(\d+)/);
    return match ? Number.parseInt(match[1], 10) : 0;
  }

  /**
   * Selects a spike preset. The picker is a dropdown, so this expands it first;
   * the trigger names the active preset once it collapses again.
   */
  async selectPreset(name: AstroSpikePresetName): Promise<void> {
    await this.presetTrigger.click();
    await this.page.getByRole("option", { name: new RegExp(name) }).click();
  }

  /** The trigger row, which names whichever preset is active. */
  getSelectedPreset(): Locator {
    return this.presetTrigger;
  }

  /**
   * Locator for a slider row's range input. `dba-ui-micro-slider` renders no
   * accessible name of its own, so the row is anchored by its visible label
   * text and the slider resolved from inside it.
   */
  private getControlSlider(label: AstroSpikeControlLabel): Locator {
    return this.controlPanel
      .locator(".slider-row")
      .filter({ hasText: label })
      .getByRole("slider");
  }

  /** Drives one of the controls-pane sliders to an absolute value. */
  async setControlValue(
    label: AstroSpikeControlLabel,
    value: number,
  ): Promise<void> {
    const slider = this.getControlSlider(label);
    await slider.evaluate((el, next) => {
      const input = el as HTMLInputElement;
      input.value = String(next);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }, value);
  }

  /**
   * Locator for a whole slider row, for assertions that need to retry while
   * Angular catches up with a signal that has already changed.
   */
  getControlRow(label: AstroSpikeControlLabel): Locator {
    return this.controlPanel.locator(".slider-row").filter({ hasText: label });
  }

  /**
   * The visible labels of every slider row in the controls pane, in display
   * order — the Diffusion preset trims this list to the controls that still do
   * anything.
   */
  async getControlLabels(): Promise<string[]> {
    // The rows are anchored by `.slider-row` for the reason given on
    // `getControlSlider`: the slider inside carries no accessible name, so the
    // label text is the only handle a user (or a test) has on a row.
    //
    // Text content, not inner text: the pane renders labels through
    // `text-transform: uppercase`, so inner text would return "GLOW" and every
    // comparison against a control name would have to shout back. Worse, an
    // absence check ("Mist is not in this list") would pass on the casing
    // alone and never test anything.
    const labels = await this.controlPanel
      .locator(".slider-row .row-label")
      .allTextContents();
    return labels.map((label) => label.trim());
  }

  /** Reads the readout text rendered beside a slider's label. */
  async getControlReadout(label: AstroSpikeControlLabel): Promise<string> {
    // `.slider-row` groups a label with its readout and slider; there is no
    // ARIA relationship exposed between them to query instead.
    const row = this.controlPanel
      .locator(".slider-row")
      .filter({ hasText: label });
    return (await row.locator(".row-value").innerText()).trim();
  }

  /** Switches between 4- and 6-arm spikes. */
  async setArmCount(count: 4 | 6): Promise<void> {
    await this.armsTabs
      .getByRole("tab", { name: `${count} spikes` })
      .click();
  }

  /** Returns the currently selected arm-count tab. */
  getSelectedArmTab(): Locator {
    return this.armsTabs.getByRole("tab", { selected: true });
  }

  /** Triggers an export and returns the suggested download filename. */
  async exportImage(): Promise<string> {
    const downloadPromise = this.page.waitForEvent("download", {
      timeout: 60_000,
    });
    await this.page
      .getByRole("button", { name: /^Export (PNG|JPEG)$/ })
      .click();
    const download = await downloadPromise;
    return download.suggestedFilename();
  }

  /** The post-export dialog asking the user to tag their post (titled "Thank you, truly" once every tag is copied). */
  getSharePrompt(): Locator {
    return this.page.getByRole("dialog", { name: /Posting your image\?|Thank you, truly/ });
  }

  /** Copies every suggested tag from the share prompt. */
  async copyShareTags(): Promise<void> {
    await this.getSharePrompt().getByRole("button", { name: "Copy all tags" }).click();
  }

  /** Turns the share prompt off for good. */
  async optOutOfSharePrompt(): Promise<void> {
    await this.getSharePrompt()
      .getByRole("button", { name: "Don't show again" })
      .click();
  }

  /** Reads the clipboard; the context must have clipboard permissions granted. */
  async readClipboard(): Promise<string> {
    return this.page.evaluate(() => navigator.clipboard.readText());
  }

  /** Locator for the visible spiked-result canvas. */
  getResultCanvas(): Locator {
    // Canvases expose no ARIA role; the component's `after-canvas` class is the
    // only stable handle available.
    return this.page.locator("canvas.after-canvas");
  }

  /** Locator for the before/after comparison divider. */
  getCompareHandle(): Locator {
    return this.page.getByRole("slider", {
      name: /before and after comparison/i,
    });
  }

  /** Clears the loaded image and returns the editor to its empty state. */
  async clearImage(): Promise<void> {
    await this.page.getByRole("button", { name: "Remove image" }).click();
  }

  /** Locator for one of the canvas tool-rail buttons, by its accessible name. */
  getCanvasTool(
    name:
      | "Zoom in"
      | "Zoom out"
      | "Reset"
      | "Remove image"
      | "Add a star detection missed",
  ): Locator {
    return this.page.getByRole("button", { name });
  }

  /**
   * The studio-level reset — the rail's ↺ button. It throws away every edit
   * AND restores the fitted view, and is disabled while there is nothing to
   * reset.
   */
  getResetButton(): Locator {
    return this.getCanvasTool("Reset");
  }

  /** Opens the how-to overlay from the controls pane header. */
  async openHowTo(): Promise<void> {
    await this.controlPanel
      .getByRole("button", { name: /How to use/i })
      .click();
  }

  /** The how-to overlay dialog. */
  getHowTo(): Locator {
    return this.page.getByRole("dialog", { name: /How to use/i });
  }


  /**
   * Chooses an export output from the split-button dropdown. The menu items are
   * identified by their descriptions, which is what the user actually reads.
   */
  async selectExportOutput(
    description: RegExp,
  ): Promise<void> {
    await this.page.locator("dba-ui-split-button button").last().click();
    await this.page.getByText(description).click();
  }

  /** Opens a star's own controls by double-clicking it on the canvas. */
  async openStarControls(clientX: number, clientY: number): Promise<void> {
    await this.page.mouse.dblclick(clientX, clientY);
  }

  /** Locator for the per-star controls docked at the top of the pane. */
  getStarControls(): Locator {
    return this.controlPanel.getByRole("region", { name: /spike controls/i });
  }

  // ---------------------------------------------------------------------------
  // Opening images: in-memory files and paste
  // ---------------------------------------------------------------------------

  /**
   * Loads an in-memory file through the dropzone's file input, removing
   * whatever is loaded first, exactly as {@link loadImage} does for a path.
   */
  async loadImageBytes(file: {
    name: string;
    mimeType: string;
    buffer: Buffer;
  }): Promise<void> {
    if ((await this.fileInput.count()) === 0) {
      await this.clearImage();
    }
    await this.fileInput.waitFor({ state: "attached" });
    await this.fileInput.setInputFiles(file);
  }

  /**
   * Pastes an image file onto the page, as Cmd/Ctrl+V with an image on the
   * clipboard would. The paste lands on the document, not in a text field.
   */
  async pasteImageFile(absolutePath: string, mimeType: string): Promise<void> {
    const base64 = readFileSync(absolutePath).toString("base64");
    const name = path.basename(absolutePath);
    await this.page.evaluate(
      ({ data, fileName, type }) => {
        const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
        const transfer = new DataTransfer();
        transfer.items.add(new File([bytes], fileName, { type }));
        document.dispatchEvent(
          new ClipboardEvent("paste", {
            clipboardData: transfer,
            bubbles: true,
            cancelable: true,
          }),
        );
      },
      { data: base64, fileName: name, type: mimeType },
    );
  }

  /** Pastes plain text onto the page, outside any text field. */
  async pasteText(text: string): Promise<void> {
    await this.page.evaluate((value) => {
      const transfer = new DataTransfer();
      transfer.setData("text/plain", value);
      document.dispatchEvent(
        new ClipboardEvent("paste", {
          clipboardData: transfer,
          bubbles: true,
          cancelable: true,
        }),
      );
    }, text);
  }

  /** The export panel's line stating the loaded image's size in pixels. */
  getSourceSizeNote(width: number, height: number): Locator {
    return this.page.getByText(new RegExp(`^${width} × ${height} px`));
  }

  /** The export panel's note that a deep source exports at 8 bits. */
  getBitDepthNote(): Locator {
    return this.page.getByTestId("bit-depth-note");
  }

  /** Any error the studio is showing (a failed load, a failed export). */
  getErrorAlert(): Locator {
    return this.page.getByRole("alert");
  }

  // ---------------------------------------------------------------------------
  // Custom presets
  // ---------------------------------------------------------------------------

  /** The "Edited" tag the preset card shows while the look has unsaved changes. */
  getPresetEditedTag(): Locator {
    // Text content is "Edited"; CSS uppercases what the user sees.
    return this.getSelectedPreset().getByText("Edited", { exact: true });
  }

  /** The card footer's button that starts saving a built-in look under a name. */
  getSaveAsNewLookButton(): Locator {
    return this.page.getByRole("button", { name: "Save as new look" });
  }

  /** The card footer's button that saves an edited custom preset as a copy. */
  getSaveAsNewButton(): Locator {
    return this.page.getByRole("button", { name: "Save as new", exact: true });
  }

  /** The card footer's button that overwrites the named custom preset. */
  getUpdatePresetButton(name: string): Locator {
    return this.page.getByRole("button", { name: `Update preset ${name}` });
  }

  /**
   * Saves the current, edited built-in look as a new preset: Save as new look,
   * type the name, press Enter.
   */
  async saveLookAsNewPreset(name: string): Promise<void> {
    await this.getSaveAsNewLookButton().click();
    const field = this.page.getByLabel("Preset name");
    await field.fill(name);
    await field.press("Enter");
  }

  /** Overwrites the active custom preset with the current look. */
  async updatePreset(name: string): Promise<void> {
    await this.getUpdatePresetButton(name).click();
  }

  /** Opens the preset dropdown. */
  async openPresetMenu(): Promise<void> {
    await this.presetTrigger.click();
  }

  /** A saved preset's row in the open dropdown's "Your presets" list. */
  getSavedPresetOption(name: string): Locator {
    return this.page
      .getByRole("list", { name: "Your presets" })
      .getByRole("button", { name: new RegExp(`^${name}`) });
  }

  // ---------------------------------------------------------------------------
  // Undo and redo
  // ---------------------------------------------------------------------------

  /** The stage's Undo button. */
  getUndoButton(): Locator {
    return this.page.getByRole("button", { name: "Undo", exact: true });
  }

  /** The stage's Redo button. */
  getRedoButton(): Locator {
    return this.page.getByRole("button", { name: "Redo", exact: true });
  }

  /** Steps back one edit with the stage's Undo button. */
  async undo(): Promise<void> {
    await this.getUndoButton().click();
  }

  /** Re-applies the last undone edit with the stage's Redo button. */
  async redo(): Promise<void> {
    await this.getRedoButton().click();
  }

  /** Steps back one edit with Cmd+Z (macOS) or Ctrl+Z (elsewhere). */
  async undoWithKeyboard(): Promise<void> {
    await this.page.keyboard.press("ControlOrMeta+z");
  }

  /** Re-applies the last undone edit with Cmd/Ctrl+Shift+Z. */
  async redoWithKeyboard(): Promise<void> {
    await this.page.keyboard.press("ControlOrMeta+Shift+z");
  }

  // ---------------------------------------------------------------------------
  // Brush: hide spikes in an area
  // ---------------------------------------------------------------------------

  /** The canvas rail button that turns the brush tool on and off. */
  getBrushTool(): Locator {
    return this.page.getByRole("button", { name: "Hide spikes in an area" });
  }

  /** The bar shown over the stage while the brush tool is on. */
  getBrushBar(): Locator {
    return this.page.getByRole("region", { name: "Hide spikes in an area" });
  }

  /** Turns the brush tool on from the canvas rail. */
  async openBrush(): Promise<void> {
    await this.getBrushTool().click();
    await expect(this.getBrushBar()).toBeVisible();
  }

  /**
   * Paints three horizontal strokes across the middle of the image with the
   * mouse, covering a broad band of it.
   */
  async paintAcrossImage(): Promise<void> {
    const box = await this.getResultCanvas().boundingBox();
    if (box === null) {
      throw new Error("result canvas has no layout");
    }
    for (const row of [0.35, 0.5, 0.65]) {
      const y = box.y + box.height * row;
      await this.page.mouse.move(box.x + box.width * 0.1, y);
      await this.page.mouse.down();
      await this.page.mouse.move(box.x + box.width * 0.9, y, { steps: 20 });
      await this.page.mouse.up();
    }
  }

  /** The brush bar's line reporting how many spikes the painted areas hide. */
  getHiddenSpikesLine(): Locator {
    return this.getBrushBar().getByText(/^\d+ spikes? hidden$/);
  }

  /** Reads how many spikes the painted areas hide, from the brush bar. */
  async getHiddenSpikeCount(): Promise<number> {
    const text = (await this.getHiddenSpikesLine().innerText()).trim();
    return Number.parseInt(text, 10);
  }

  /** Removes every painted area with the brush bar's Clear all. */
  async clearBrushAreas(): Promise<void> {
    await this.getBrushBar().getByRole("button", { name: "Clear all" }).click();
  }

  /** Leaves the brush tool with the brush bar's Done. */
  async finishBrushing(): Promise<void> {
    await this.getBrushBar().getByRole("button", { name: "Done" }).click();
  }
}
