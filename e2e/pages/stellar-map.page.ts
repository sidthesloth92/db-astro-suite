import { Locator, Page } from "@playwright/test";
import { ACCESS_KEY_STORAGE_KEY } from "../../tools/astrogram/src/app/services/astrosolve.constants";

/**
 * Astronomical kind of a catalogue object, as exposed on each marker's
 * `data-kind` test hook.
 */
export type AnnotationMarkerKind =
  | "galaxy"
  | "open-cluster"
  | "globular-cluster"
  | "planetary-nebula"
  | "nebula"
  | "quasar"
  | "star"
  | "galaxy-cluster"
  | "other";

/**
 * Toggle tiles of the Annotation filters panel, by their visible label
 * (which is also the accessible name of the tile button).
 */
export type AnnotationFilterTile =
  | "Show labels"
  | "Show magnitudes"
  | "Show distance"
  | "Named objects only"
  | "Named Stars"
  | "HD Stars"
  | "Unnamed Survey Stars"
  | "Messier"
  | "NGC"
  | "IC"
  | "Caldwell"
  | "Sharpless"
  | "LDN / LBN"
  | "Galaxies"
  | "Galaxy Clusters"
  | "Open Clusters"
  | "Globular Clusters"
  | "Planetary Nebulae"
  | "Nebulae"
  | "Quasars";

/**
 * Object types that own a colour, in the plural the UI uses for them: the
 * swatch is named `Color for <plural>` and the Selected Target action reads
 * `Apply to all <plural>`.
 */
export type AnnotationTypePlural =
  | "stars"
  | "galaxy clusters"
  | "galaxies"
  | "open clusters"
  | "globular clusters"
  | "planetary nebulae"
  | "nebulae"
  | "quasars";

/**
 * Sections of the Annotation filters panel, by their visible title, in the
 * order the panel lists them from top to bottom.
 */
export type AnnotationFilterSection =
  | "Display"
  | "Stars"
  | "Catalogs"
  | "Object types";

const ANNOTATION_FILTER_SECTIONS: readonly AnnotationFilterSection[] = [
  "Display",
  "Stars",
  "Catalogs",
  "Object types",
];

/**
 * Label styles of the Annotation style panel, by the value of their option
 * in the "Label style" select.
 */
export type AnnotationLabelStyle =
  | "minimal"
  | "atlas"
  | "callout"
  | "signal"
  | "tag";

/**
 * The one-line description the Annotation style panel shows under the
 * "Label style" select for the style in use. It is redrawn together with the
 * map, so seeing it means the labels are drawn in that style.
 */
const LABEL_STYLE_DESCRIPTIONS: Readonly<Record<AnnotationLabelStyle, string>> =
  {
    minimal: "Thin ring, plain text",
    atlas: "Star-chart symbols, serif names",
    callout: "Leader line, name on a shelf",
    signal: "Corner brackets, data card",
    tag: "Solid colour pill, one line",
  };

/** A rectangle on the page, in CSS pixels, as `Locator.boundingBox()` reports it. */
export interface PageRectangle {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The two colours of the Annotation style panel, as `rgb(r, g, b)` strings. */
export interface AnnotationStyleColors {
  /** The "Circle color" picker. */
  circle: string;
  /** The "Label color" picker. */
  label: string;
}

/**
 * Upload limits served by the mocked `GET /api/v1/limits`. Same shape and
 * values as the Astrosolve server defaults, so the pre-upload validation
 * behaves exactly as it does against a real backend.
 */
const MOCK_UPLOAD_LIMITS = {
  maxBytes: 25 * 1024 * 1024,
  minDimension: 1000,
  maxDimension: 8000,
  allowedExtensions: [".jpg", ".jpeg", ".png"],
};

/** What one map marker currently shows, read from its test hooks. */
interface MarkerSnapshot {
  /** Value of the marker's `data-kind` hook. */
  kind: string | null;
  /** True for a marker flagged `data-anonymous-star="true"`. */
  isAnonymousStar: boolean;
  /** Computed ring colour, as `rgb(r, g, b)`. */
  ringColor: string;
  /** Computed colour of the text label, or `null` when the marker has none. */
  labelColor: string | null;
}

/**
 * Page Object for the Stellar Map mode of astrogram (preview, annotation
 * layer, and stellar-mode inspector panels). Every locator is semantic
 * (role, label, text or test id).
 */
export class StellarMapPage {
  constructor(private readonly page: Page) {}

  /**
   * Seeds an Astrosolve access key in browser storage so ASTROSOLVE goes
   * straight to the solve request instead of opening the access-key modal.
   * Call it BEFORE `navigate()`: the key is written as the page starts loading.
   */
  async storeAccessKey(key: string): Promise<void> {
    await this.page.addInitScript(
      ([storageKey, value]) => window.localStorage.setItem(storageKey, value),
      [ACCESS_KEY_STORAGE_KEY, key],
    );
  }

  /**
   * Replaces the Astrosolve backend with canned responses, so a test never
   * reaches a real server: `GET /api/v1/limits` answers with the server
   * defaults and `POST /api/v1/solve` answers with the JSON file at
   * `solveResponseFile` (a full `{ code, message, details }` envelope). Any
   * other call to the API is refused. Call it BEFORE `navigate()`.
   */
  async mockAstrosolveApi(solveResponseFile: string): Promise<void> {
    // Playwright tries the most recently registered route first, so the
    // refuse-everything guard goes in first and the two real endpoints win.
    await this.page.route("**/api/v1/**", (route) => route.abort());
    await this.page.route("**/api/v1/limits", (route) =>
      route.fulfill({ status: 200, json: MOCK_UPLOAD_LIMITS }),
    );
    await this.page.route("**/api/v1/solve", (route) => {
      if (route.request().method() !== "POST") {
        return route.fallback();
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        path: solveResponseFile,
      });
    });
  }

  async navigate() {
    await this.page.goto("http://localhost:4201/astrogram/");
    // Wait for either shell sentinel — the redesign mounts a desktop or
    // mobile shell based on viewport, and either confirms the app
    // bootstrapped before mode-tab interaction.
    await this.page
      .getByTestId(/^(desktop|mobile)-shell$/)
      .first()
      .waitFor({ state: "visible" });
  }

  async switchToStellarMapMode() {
    // The mode switcher was converted from buttons to role="tab" in the
    // Direction B redesign — `.first()` selects the desktop tab when
    // both desktop and mobile shells are present.
    await this.page
      .getByRole("tab", { name: /Stellar Map/i })
      .first()
      .click();
  }

  async switchToInfographicMode() {
    await this.page
      .getByRole("tab", { name: /Infographic/i })
      .first()
      .click();
  }

  getInfographicModeButton(): Locator {
    return this.page.getByRole("tab", { name: /Infographic/i }).first();
  }

  getStellarMapModeButton(): Locator {
    return this.page.getByRole("tab", { name: /Stellar Map/i }).first();
  }

  /** Visible in the preview panel when no image has been uploaded. */
  getUploadTargetHeading(): Locator {
    return this.page.getByText("Upload Target");
  }

  /** The ASTROSOLVE plate-solve trigger button in the config panel. */
  getAstrosolveButton(): Locator {
    return this.page.getByRole("button", { name: /ASTROSOLVE/i });
  }

  /**
   * Uploads an image into the stellar-upload panel the way a user does:
   * clicks the "Upload Target" card and answers the file chooser it opens.
   * The card is a real button, so the click waits until it is rendered and
   * live, which also guarantees the hidden file input behind it is bound
   * (setting files on that input too early used to no-op silently).
   */
  async uploadImage(absolutePath: string) {
    const fileChooserPromise = this.page.waitForEvent("filechooser");
    await this.page.getByRole("button", { name: /Upload Target/ }).click();
    const fileChooser = await fileChooserPromise;
    await fileChooser.setFiles(absolutePath);
  }

  /**
   * Runs the plate solve on the uploaded image and waits for the solved
   * objects to be drawn on the map. Needs a stored access key and a solve
   * response (see `storeAccessKey` and `mockAstrosolveApi`).
   */
  async solveUploadedImage(): Promise<void> {
    await this.getAstrosolveButton().click();
    await this.getFirstAnnotationMarker().waitFor({ state: "visible" });
  }

  /**
   * The "+" add annotation button visible after image upload.
   * The button has no visible text label — it is SVG-only and exposes its
   * accessible name through the `title` attribute ("Add annotation").
   */
  getAddAnnotationButton(): Locator {
    return this.page.getByRole("button", { name: "Add annotation" });
  }

  /**
   * All rendered annotation marker circles inside the annotations layer.
   * Each one carries `data-testid="annotation-marker"`.
   */
  getAnnotationMarkers(): Locator {
    return this.page.getByTestId("annotation-marker");
  }

  /** The first annotation marker in the preview. */
  getFirstAnnotationMarker(): Locator {
    return this.getAnnotationMarkers().first();
  }

  /**
   * The text label drawn for the object called `name` (for example
   * "IC 342"). Matches the whole name, so "PGC 1369" does not also match
   * "PGC 13693". An anonymous field star has no label to find.
   */
  getAnnotationLabel(name: string): Locator {
    return this.page.getByTestId("annotation-label").filter({
      hasText: new RegExp(`^\\s*${escapeRegex(name)}(\\s|$)`, "i"),
    });
  }

  /** Every text label on the map whose text contains `text` (case-insensitive). */
  getAnnotationLabelsContaining(text: string): Locator {
    return this.page.getByTestId("annotation-label").filter({ hasText: text });
  }

  /** The marker (ring) of the object whose label reads `name`. */
  getAnnotationMarker(name: string): Locator {
    return this.getAnnotationMarkers().filter({
      has: this.getAnnotationLabel(name),
    });
  }

  /**
   * The astronomical kind (`data-kind`) of the object whose label reads
   * `name`, for example "nebula" or "open-cluster".
   */
  async getAnnotationKind(name: string): Promise<string | null> {
    return this.getAnnotationMarker(name).getAttribute("data-kind");
  }

  /**
   * Where the marker (ring or symbol) of the object whose label reads `name`
   * is drawn, as a rectangle on the page.
   */
  async getAnnotationMarkerBox(name: string): Promise<PageRectangle> {
    const marker = this.getAnnotationMarker(name);
    await marker.waitFor({ state: "visible" });
    const box = await marker.boundingBox();
    if (!box) {
      throw new Error(`The marker of ${name} has no bounding box`);
    }
    return box;
  }

  /**
   * Where the label of the object called `name` is drawn, as a rectangle on
   * the page. Waits for the label to be on the map and for every web font to
   * be loaded, so the rectangle is the settled one and not that of a
   * fallback font about to be swapped.
   */
  async getAnnotationLabelBox(name: string): Promise<PageRectangle> {
    const label = this.getAnnotationLabel(name);
    await label.waitFor({ state: "visible" });
    await this.page.evaluate(() => document.fonts.ready.then(() => undefined));
    const box = await label.boundingBox();
    if (!box) {
      throw new Error(`The label of ${name} has no bounding box`);
    }
    return box;
  }

  /**
   * Selects the object called `name` by clicking its label on the map, and
   * waits for the map toolbar to switch to its selected state. On desktop
   * the inspector then opens the Selected Target panel on its own.
   */
  async selectAnnotation(name: string): Promise<void> {
    await this.getAnnotationLabel(name).click();
    await this.page
      .getByRole("button", { name: "Delete annotation" })
      .waitFor({ state: "visible" });
  }

  /**
   * Number of markers on the map, optionally only those of one kind
   * (`data-kind`).
   */
  async countMarkers(kind?: AnnotationMarkerKind): Promise<number> {
    const markers = await this.readMarkers();
    return markers.filter((m) => kind === undefined || m.kind === kind).length;
  }

  /**
   * Number of anonymous field-star marks on the map (markers flagged
   * `data-anonymous-star="true"`): survey stars drawn as small rings.
   */
  async countAnonymousStarMarks(): Promise<number> {
    const markers = await this.readMarkers();
    return markers.filter((m) => m.isAnonymousStar).length;
  }

  /** Number of markers of `kind` whose ring is drawn in `rgb` (e.g. `rgb(255, 0, 0)`). */
  async countMarkersWithRingColor(
    kind: AnnotationMarkerKind,
    rgb: string,
  ): Promise<number> {
    const markers = await this.readMarkers();
    return markers.filter((m) => m.kind === kind && m.ringColor === rgb).length;
  }

  /**
   * The distinct ring colours currently drawn for markers of `kind`, as
   * sorted `rgb(r, g, b)` strings. One entry means every marker of that kind
   * shares a colour; an empty list means none is on the map.
   */
  async getRingColors(kind: AnnotationMarkerKind): Promise<string[]> {
    const markers = await this.readMarkers();
    return distinctSorted(
      markers.filter((m) => m.kind === kind).map((m) => m.ringColor),
    );
  }

  /**
   * The distinct text-label colours currently drawn for markers of `kind`,
   * as sorted `rgb(r, g, b)` strings. Markers without a label are skipped.
   */
  async getLabelColors(kind: AnnotationMarkerKind): Promise<string[]> {
    const markers = await this.readMarkers();
    return distinctSorted(
      markers
        .filter((m) => m.kind === kind)
        .map((m) => m.labelColor)
        .filter((color): color is string => color !== null),
    );
  }

  /**
   * Reads every marker's test hooks and rendered colours in one pass. The
   * kind and the anonymous-star flag are `data-*` attributes, which no
   * semantic locator can filter on, so they are read off the test-id locator.
   */
  private async readMarkers(): Promise<MarkerSnapshot[]> {
    return this.getAnnotationMarkers().evaluateAll((elements) =>
      elements.map((element) => {
        const marker = element as HTMLElement;
        const label = Array.from(marker.children).find(
          (child) =>
            (child as HTMLElement).dataset["testid"] === "annotation-label",
        );
        return {
          kind: marker.dataset["kind"] ?? null,
          isAnonymousStar: marker.dataset["anonymousStar"] === "true",
          ringColor: getComputedStyle(marker).borderTopColor,
          labelColor: label ? getComputedStyle(label).color : null,
        };
      }),
    );
  }

  /**
   * Adds a custom annotation by clicking the "+" button and waits for the
   * first marker to become visible in the preview.
   */
  async addCustomAnnotation(): Promise<void> {
    await this.getAddAnnotationButton().click();
    await this.getFirstAnnotationMarker().waitFor({ state: "visible" });
  }

  /**
   * Drags the given annotation marker by `dx` pixels on X and `dy` pixels on Y.
   * Uses the low-level `page.mouse` API to control the delta precisely — this
   * allows the component's 3 px threshold to distinguish a drag from a click.
   */
  async dragAnnotationBy(
    marker: Locator,
    dx: number,
    dy: number,
  ): Promise<void> {
    await marker.waitFor({ state: "visible" });
    const box = await marker.boundingBox();
    if (!box) {
      throw new Error("Annotation marker has no bounding box — cannot drag");
    }
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    await this.page.mouse.move(cx, cy);
    await this.page.mouse.down();
    await this.page.mouse.move(cx + dx, cy + dy, { steps: 10 });
    await this.page.mouse.up();
    // Allow the 0.25s CSS position transition on .annotation-marker to settle
    // before the caller reads boundingBox().
    await this.page.waitForTimeout(300);
  }

  // ── Stellar-mode inspector panels ──────────────────────────────────

  /**
   * One toggle tile of the Annotation filters panel (the panel the stellar
   * rail opens on). The tile is a button that reads pressed (`aria-pressed`)
   * while its filter is on.
   */
  getAnnotationFilterTile(tile: AnnotationFilterTile): Locator {
    return this.page.getByRole("button", { name: tile, exact: true });
  }

  /**
   * Flips one toggle tile of the Annotation filters panel. Callers assert
   * the effect on the map, and the pressed state of the tile where it matters.
   */
  async toggleAnnotationFilter(tile: AnnotationFilterTile): Promise<void> {
    await this.getAnnotationFilterTile(tile).click();
  }

  /**
   * The section of the Annotation filters panel a tile is listed under: the
   * last section title that sits above the tile. The sections have no
   * accessible name to scope a locator to, so the tile is placed by where it
   * is drawn in the panel. `null` when no section title is above the tile.
   */
  async getSectionOfAnnotationFilter(
    tile: AnnotationFilterTile,
  ): Promise<AnnotationFilterSection | null> {
    const tileLocator = this.getAnnotationFilterTile(tile);
    await tileLocator.waitFor({ state: "visible" });
    const tileBox = await tileLocator.boundingBox();
    if (!tileBox) {
      throw new Error(`The ${tile} tile has no bounding box`);
    }
    let section: AnnotationFilterSection | null = null;
    for (const title of ANNOTATION_FILTER_SECTIONS) {
      const titleBox = await this.page
        .getByText(title, { exact: true })
        .boundingBox();
      if (titleBox && titleBox.y <= tileBox.y) {
        section = title;
      }
    }
    return section;
  }

  /**
   * The "Deep-sky max magnitude" limit of the Display section: a slider from
   * 0 to its top stop, which means "All" (no deep-sky object is hidden for
   * being too faint).
   */
  getDeepSkyMagnitudeSlider(): Locator {
    return this.page.getByRole("slider", {
      name: "Deep-sky max magnitude",
      exact: true,
    });
  }

  /**
   * The value written beside a magnitude slider of the Annotation filters
   * panel, for example "All" or "15.0".
   */
  getMagnitudeReadout(text: string): Locator {
    return this.page.getByText(text, { exact: true });
  }

  /**
   * Drags the "Deep-sky max magnitude" limit to `magnitude` (a multiple of
   * 0.5 below the top stop), hiding the deep-sky objects fainter than it.
   */
  async setMaxDeepSkyMagnitude(magnitude: number): Promise<void> {
    await this.getDeepSkyMagnitudeSlider().fill(String(magnitude));
  }

  /**
   * Drags the "Deep-sky max magnitude" limit all the way to its top stop,
   * "All", so no deep-sky object is hidden for being too faint.
   */
  async raiseMaxDeepSkyMagnitudeToAll(): Promise<void> {
    const slider = this.getDeepSkyMagnitudeSlider();
    const max = await slider.getAttribute("max");
    if (max === null) {
      throw new Error("Deep-sky max magnitude slider has no max attribute");
    }
    await slider.fill(max);
  }

  /**
   * The "Show labels" / "Hide labels" button beside the Unnamed Survey Stars tile.
   * It is only on the panel while Unnamed Survey Stars is on, and its accessible name
   * ("Show labels on unnamed survey stars") sets it apart from Display's "Show labels".
   */
  getFieldStarLabelsButton(action: "Show" | "Hide"): Locator {
    return this.page.getByRole("button", {
      name: `${action} labels on unnamed survey stars`,
      exact: true,
    });
  }

  /** Switches the survey designations of unnamed survey stars on, from the Stars section. */
  async showFieldStarLabels(): Promise<void> {
    await this.getFieldStarLabelsButton("Show").click();
  }

  /**
   * Drags the Stars "Star max magnitude" limit all the way to its faintest
   * setting, so no star is hidden for being too faint.
   */
  async raiseMaxStarMagnitudeToMaximum(): Promise<void> {
    const slider = this.page.getByRole("slider", { name: "Star max magnitude" });
    const max = await slider.getAttribute("max");
    if (max === null) {
      throw new Error("Max magnitude slider has no max attribute to raise to");
    }
    await slider.fill(max);
  }

  /**
   * The colour swatch of one object type on the Annotation filters panel
   * (a native colour input named `Color for <plural>`).
   */
  getTypeColorSwatch(type: AnnotationTypePlural): Locator {
    return this.page.getByLabel(`Color for ${type}`, { exact: true });
  }

  /**
   * Picks `hex` (lower-case `#rrggbb`) on the swatch of one object type,
   * recolouring every object of that type that has no colour of its own.
   */
  async setTypeColor(type: AnnotationTypePlural, hex: string): Promise<void> {
    await this.getTypeColorSwatch(type).fill(hex);
  }

  /** Clicks "Reset type colors", restoring every object type's default colour. */
  async resetTypeColors(): Promise<void> {
    await this.page
      .getByRole("button", { name: "Reset type colors", exact: true })
      .click();
  }

  /**
   * The "Use one color" toggle beside "Reset type colors". It reads pressed
   * (`aria-pressed`) while every object type is drawn in the one colour of
   * the Annotation style panel.
   */
  getUseOneColorButton(): Locator {
    return this.page.getByRole("button", {
      name: "Use one color",
      exact: true,
    });
  }

  /** Switches "Use one color" on, or off again when it is already on. */
  async toggleUseOneColor(): Promise<void> {
    await this.getUseOneColorButton().click();
  }

  /**
   * Picks `hex` (lower-case `#rrggbb`) as the circle colour of the selected
   * object, in the Selected Target panel. "Circle color" also names the
   * global picker of the Annotation style panel, so this first waits for the
   * label input that only the Selected Target panel has (the two panels are
   * never shown together).
   */
  async setSelectedAnnotationCircleColor(hex: string): Promise<void> {
    await this.getSelectedAnnotationLabelInput().waitFor({ state: "visible" });
    await this.page.getByLabel("Circle color", { exact: true }).fill(hex);
  }

  /**
   * The "Apply to all <plural>" action(s) of the Selected Target panel. One
   * appears beside each colour picker (circle first, then label) only while
   * the selected object has its own colour for that picker.
   */
  getApplyToAllButtons(type: AnnotationTypePlural): Locator {
    return this.page.getByRole("button", {
      name: `Apply to all ${type}`,
      exact: true,
    });
  }

  /**
   * Gives the selected object's own circle colour to its whole type by
   * clicking the circle picker's "Apply to all <plural>" action.
   */
  async applySelectedCircleColorToAll(type: AnnotationTypePlural): Promise<void> {
    await this.getApplyToAllButtons(type).first().click();
  }

  /**
   * The "Use type color" revert chip(s) of the Selected Target panel, shown
   * beside a colour picker only while the selected object overrides it.
   */
  getUseTypeColorButtons(): Locator {
    return this.page.getByRole("button", {
      name: "Use type color",
      exact: true,
    });
  }

  /**
   * Opens the global "Annotation style" inspector panel from the stellar
   * rail. Panel header reads `Circle` / `Label`; this method drives the
   * rail item by its accessible name.
   */
  async openAnnotationStylePanel(): Promise<void> {
    await this.page
      .getByRole("navigation")
      .getByRole("button", { name: "Annotation style", exact: true })
      .click();
  }

  /**
   * Opens the "Annotation filters" inspector panel from the stellar rail.
   * It is the panel the rail starts on, so this is only needed to come back
   * from another panel.
   */
  async openAnnotationFiltersPanel(): Promise<void> {
    await this.page
      .getByRole("navigation")
      .getByRole("button", { name: "Annotation filters", exact: true })
      .click();
  }

  /**
   * Reads the two colours of the Annotation style panel ("Circle color" and
   * "Label color"): the one colour pair "Use one color" draws every object
   * type in. Opens the Annotation style panel to read them and comes back to
   * the Annotation filters panel. Call it while no object is selected, since
   * the Selected Target panel has a "Circle color" of its own.
   */
  async readAnnotationStyleColors(): Promise<AnnotationStyleColors> {
    await this.openAnnotationStylePanel();
    const circle = await this.page
      .getByLabel("Circle color", { exact: true })
      .inputValue();
    const label = await this.page
      .getByLabel("Label color", { exact: true })
      .inputValue();
    await this.openAnnotationFiltersPanel();
    return { circle: hexToRgb(circle), label: hexToRgb(label) };
  }

  /**
   * Picks a label style in the "Label style" select of the Annotation style
   * panel (open it first with `openAnnotationStylePanel`), and waits until
   * the panel describes that style, which is when the map is drawn in it.
   */
  async chooseLabelStyle(style: AnnotationLabelStyle): Promise<void> {
    await this.page
      .getByRole("combobox", { name: "Label style", exact: true })
      .selectOption(style);
    await this.page
      .getByText(LABEL_STYLE_DESCRIPTIONS[style], { exact: true })
      .waitFor({ state: "visible" });
  }

  /**
   * Opens the per-marker "Selected Target" panel from the stellar rail.
   * The rail item only appears once an annotation is selected.
   */
  async openSelectedAnnotationPanel(): Promise<void> {
    await this.page
      .getByRole("navigation")
      .getByRole("button", { name: "Selected Target", exact: true })
      .click();
  }

  /**
   * Clicks the annotation marker at the given index. Used as the
   * behavioural trigger to surface the "Selected Target" rail item.
   */
  async selectAnnotationMarker(index: number): Promise<void> {
    await this.getAnnotationMarkers().nth(index).click();
  }

  /**
   * Writes a new label into the selected-annotation `Label` input. The
   * input exposes `aria-label="Annotation label"` from
   * `annotation-selected-panel.component.html`.
   */
  async setSelectedAnnotationLabel(text: string): Promise<void> {
    const input = this.page.getByLabel("Annotation label", { exact: true });
    await input.fill(text);
  }

  /**
   * Clicks the per-marker `Revert` button in the Selected Target panel.
   * This restores the original label plus the global style overrides.
   */
  async revertSelectedAnnotationLabel(): Promise<void> {
    await this.page.getByRole("button", { name: "Revert", exact: true }).click();
  }

  /**
   * Returns the locator for the selected-annotation label input — used
   * by tests that need to assert the current value after a revert.
   */
  getSelectedAnnotationLabelInput(): Locator {
    return this.page.getByLabel("Annotation label", { exact: true });
  }

  /**
   * Toggles the named stellar capture/annotation filter switch. The
   * switch accessible name on each row is `<filter name> filter`.
   */
  async toggleStellarFilter(filterName: string): Promise<void> {
    await this.page
      .getByRole("switch", { name: `${filterName} filter` })
      .click();
  }

  /**
   * Sets a custom seconds-per-frame for the named filter row in the
   * Capture panel. The numeric input is labelled
   * `<filter name> seconds per frame`.
   */
  async setCustomSecondsPerFrame(
    filterName: string,
    seconds: number,
  ): Promise<void> {
    const input = this.page.getByLabel(`${filterName} seconds per frame`, {
      exact: true,
    });
    await input.fill(String(seconds));
    await input.blur();
  }

  /**
   * Returns the "Total Integration: <value>" line text from the caption
   * region — used to assert that capture-panel changes propagate to the
   * card document.
   */
  async getIntegrationTotalText(): Promise<string> {
    return (
      await this.page.getByText(/Total Integration:/i).first().innerText()
    ).trim();
  }
}

/** Escapes regex metacharacters so `value` is matched literally. */
function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * The `rgb(r, g, b)` form the browser reports for a `#rrggbb` colour, so a
 * colour picker's value compares with a colour read off the map.
 */
function hexToRgb(hex: string): string {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!match) {
    throw new Error(`Not a #rrggbb colour: ${hex}`);
  }
  const [red, green, blue] = match.slice(1).map((pair) => parseInt(pair, 16));
  return `rgb(${red}, ${green}, ${blue})`;
}

/** The distinct values of `values`, sorted, so two reads compare with `toEqual`. */
function distinctSorted(values: string[]): string[] {
  return [...new Set(values)].sort();
}
