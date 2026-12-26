# Cullestial design handoff

**Status: WAITING FOR APPROVAL.** Do not implement anything here until DB changes this line to `APPROVED`.

This folder is the design for Cullestial, the sub-frame culling tool. It is always updated in place on the `cullestial-design` branch, so the newest version is always here. It holds no app code.

Live, clickable version (private to DB): https://claude.ai/artifact/Vu8UgPBtkYH6vHEnQmagLB

## What is in the folder

| Path | Use it for |
| --- | --- |
| `briefs/brief-1.md`, `briefs/brief-2.md` | What the app must do. Part 2 adds to part 1 and wins where they differ. Changes DB asked for after the briefs are in this README, and win over both. |
| `screens/*.jpg` | How each state must look, at 1440 x 900 (saved at 2x). |
| `screens/*.html` | The same states as plain pages. Read exact sizes, spacing and markup here. Open them from inside the repo so the fonts load. |
| `source/Main.dc.html` | The working prototype, with the state logic in its script. The other files there only open it in one state. |
| `assets/` | The suite styles and the sample star frame the pages use. |

## Screens

| File | State | Brief 2 |
| --- | --- | --- |
| `01-main` | Best frame marked, one row selected, three ticked | New state 1 |
| `02-b-held` | B held, Details open, star values green | 2 |
| `03-details` | Details with both frames' values | 3 |
| `04-side-by-side` | Two pictures, whole window | 4 |
| `05-about-the-levels` | Guide open above the list | 5 |
| `06-markers-hidden` | "Show stack markers" | 6 |
| `07-long-why` | Long Why texts, full text on hover | 7 |
| `08-permission-message` | Permission message | 8 |
| `09-rejected-delete` | Rejected tab, delete asks first | Brief 1, screen 6 |
| `10-full-screen` | Full screen with the info columns | Added after the briefs |
| `11-full-screen-picture-only` | Full screen, info hidden, zoomed in | Added after the briefs |
| `12-shortcuts` | The shortcuts window | Added after the briefs |
| `13-auto-mark-menu` | The Auto-mark menu, nothing ticked | Added after the briefs |
| `17-full-screen-play-speed` | Full screen with the play speed menu open | Added after the briefs |
| `14-main-1288x702`, `15-full-screen-1288x702` | The same screens in the window size DB uses | Check against these too |
| `16-play-speed-menu` | The play speed menu open | Added after the briefs |

**Not designed yet:** Start, Measuring, a frame that cannot be read, and the narrow window. Do not invent these. Keep what the app has and only apply the suite styles.

## Keep it calm

DB finds the current app too busy. This is the main goal of the redesign.

- One strong button per screen: Move. Everything else is quiet text or an icon without a border until hovered.
- Do not add rows. A new control goes into a menu that is already there.
- "Sub-frame culling" is gone from the header.
- Show a control only when it can be used. "Compare within" appears only when the folder mixes filters or settings, beside Auto-mark. "Clear marks" appears only when something is ticked.

## Layout

Design for a window of 1288 x 702 first, then 1440 x 900. The screen must work without page scrolling from 1180 x 640 up.

- **Header, 44 px:** name and version on the left, the folder and Rescan in the exact centre of the window, Shortcuts on the right. The centre stays put whatever the length of the folder name. The two tooltips open sideways inside the header, so they do not cover the picture. Shortcuts is quiet grey text with no border, icon or key box, so it blends in. The GitHub link is gone, at DB's request.
- **Folder field:** a folder icon, the folder name and a pencil. A click anywhere on it opens the folder picker. The tooltip says "Choose another folder". Cut names longer than 300 px and show them in full on hover.
- The browser only gives the app the name of the picked folder, never the full path on the disk. Show the name. For a picked folder with subfolders in use, "NGC 1893 / Lights" is fine.
- **Rescan** is an icon beside it. The tooltip says "Rescan for new files". Turn the icon while it works, and stand still under reduced motion.
- **Measure again is removed**, confirmed by DB. Take out the button and any code only it uses. Keep the measuring itself, because opening a folder and Rescan still need it. Brief 1 still lists Measure again; this line replaces it.
- The permission message now says "click the folder name at the top" in place of "with Other folder".
- **Picture pane,** top to bottom: icon bar 38 px, the picture, file row 30 px, key bar 28 px. Things used often are above the picture, things used rarely are below. That order is a direct request from DB.
- Pane width is `max(680px, min(100vh - 140px, 100% - 610px))`, so a square frame fills the height and the icon bar always fits. **Do not add more rows above or below the picture.** Picture size is a direct request from DB.
- In a small window the pane is wider than a square picture. Centre the picture and leave the sides black.
- **Wider frames** (3:2, 4:3) leave free space above and below. Keep the picture centred between the bars.
- **File row:** position, file name, tag, Set as best, details.
- **Key bar:** the main keys, always visible. When the pane is narrow, drop `drag` first (under 810 px), then `wheel` (under 735 px).
- **Divider,** 7 px.
- **Right pane:** one row of 46 px with the tabs and Auto-mark, then the list, then a footer of 56 px with Move.
- List rows are 26 px, header 30 px. That gives 27 rows at 1440 x 900 and 20 at 1288 x 702.

## Auto-mark menu

- One button beside the tabs opens it. It replaces the row of level buttons.
- Each level shows its name, its limit, when to use it, and how many frames it would mark. Work out the counts when the menu opens.
- Choosing a level marks the frames at once and shows the message in the footer.
- "About the levels" is the last item and opens the full guide above the list.
- It is not shown on the Rejected tab.

## Decisions that are easy to miss

- **The key bar shows only the main keys.** Shortcuts in the header and the `?` key show the full list, and each icon's tooltip shows its own key.
- **Details opens in the right pane, under the list.** It never touches the picture. At 1440 x 900 twelve rows of the list stay visible, at 1288 x 702 about four.
- **Only one of Details and About the levels is open at a time.** Opening one closes the other, so the list keeps a usable height.
- **Every Details line is a fixed 27 px with room for the star value**, even when it is empty. Nothing moves while stepping or holding B.
- In each Details line, the standard ("sharp up to 1.27") sits under the label and the star value sits under the number, so the two numbers line up.
- **Fixed widths for buttons and tags that change text:** Set as best, Details, and the tag beside the file name.
- While B is held, the tag space shows "Best frame" in place of "Marked to reject". The list still shows the tick.
- **Three row states use three different signals**, so one row can have all of them: selected is a cyan outline, ticked is a pink box and pink row, best is a star and a green `#` cell (plus a faint green row when it is not ticked).
- **Why is cut to one line**, with the full text on hover. Details always has room for the full text.
- Stars, Worth and File are the last columns. They need a sideways scroll in smaller windows, or a drag of the divider. The file name of the selected frame is always under the picture.
- Under the picture, cut the file name at the start, never at the end, so the date and number always show.
- Labels say what a button will do next: Show / Hide details. For icon buttons the tooltip says it.
- Details is disabled in Side by side, because the pane it lives in is hidden.
- Deleting for good is red, outlined, and asks in the pane. Put back is the main action on that tab.

## Icon bar

One row above the picture. Left to right: Play, play speed, zoom with the zoom in percent beside it, Side by side, stack markers, a thin line, the stack advice, and Full screen at the far right. Buttons are 32 x 30 px with no border.

- **Stack advice:** "Stack 90.1%. Remove this and 5 more for 7.2% more", then "Mark these 6". It is shorter than in the briefs so that everything fits on one row. The full sentence, with the green band, is in the tooltip. If the row is too narrow, cut the sentence, never the button.
- During play and on the Rejected tab only the stack size shows. The space of the rest stays.
- Play speed opens a small menu inside the row: Slow, Medium, Fast. The current one is marked. Medium is the default. After a choice, give the focus back to the list so the shortcuts keep working.
- The zoom icon switches between full detail (100%) and fit to screen. The wheel gives the steps in between. The percent has a fixed width, so nothing moves while zooming.
- **`Z` always fits the picture to the screen.** It is not a switch, and it does nothing when the picture already fits. This replaces "Z full detail" in the briefs. Full detail has no key.
- Every icon has a tooltip and the same `aria-label`: what it will do next, then its key. Example: "Hide stack markers, M".
- The icon itself changes shape with the state, so colour is never the only sign.
- Tooltips open upwards, over the header, so they do not cover the picture.

## Full screen

- `F` or the full screen icon opens it. `F` or `Esc` goes back to the normal screen, with the same frame selected, the same ticks and the same place in the list.
- Also ask the browser for real full screen. If the browser refuses, still fill the window. If the user leaves the browser's full screen, leave this mode too.
- The picture gets the full height. Only the stack area drawing and the floating bar (below) sit on it. Square frames leave free space at the sides, and the info goes there, in two columns of at least 270 px.
- **Wider frames** (3:2, 4:3) need a smaller picture to keep both columns. `I` hides them and gives the picture everything.
- `I` hides and shows the info. With it hidden, the picture gets the whole window.

**Floating bar, for everything that changes how the picture looks.** It sits at the bottom centre of the picture, 18 px from the edge, 44 px high.

- Always: Play, play speed (icon and its name, menu opens upwards), zoom icon with the zoom in percent, Side by side, stack markers. Same icons, tooltips and actions as the icon bar on the normal screen.
- Only while the info is hidden: position ("3 of 22") and a fixed slot for "Reject" or "Best" on the left, **Show info** and Leave full screen on the right.
- It fades out after 2.5 seconds without mouse movement or a key press, and comes back on the next one. So pressing `R` always shows the new state for a moment.
- It does not fade while the mouse is on it, while the speed menu is open, or while it has keyboard focus. Autoplay does not bring it back.
- It is only for full screen. On the normal screen nothing covers the picture.
- Hidden while Side by side is on, because the normal icon bar is there then.

- Side by side works here too. The icon bar and the rows under the picture come back, and only the header stays hidden.

**Left column, about this frame:** position, quality, full Why text and time. Then:

- *Measurements.* One bar per measurement, filling from left to right, with the value at the end. Longer is always better, so measures where low is good (size, trail, sky, noise, out of frame) are flipped. The full names from Details are in the tooltip.
  - **Bar colour is the app's own rating of that measurement:** green is fine, orange is a mild fault, red is a clear fault. It must agree with the Why text, so take it from the same checks that write Why and do not add new cutoffs. A frame called "slightly trailed" gets an orange Trail bar even when the number looks good.
  - `!` (mild) or `!!` (clear) after the value repeats the rating, so colour is not the only sign.
  - **The thin light line under each bar is the best frame** on the same scale. While the best frame itself is on screen, both are the same length.
  - Scale: from the worst to the best value in the folder, leaving out extreme frames so one bad frame does not squash the rest. Keep the scale fixed while stepping. The scale limits in the design are sample values, and so are the limits for Out of frame, Worth and Stars, which have no Why word of their own.
- *Against the folder.* One line per measure with a mark for every frame in the list. Right is always better, so size and trail are flipped. Cyan is this frame, green is the best frame. With thousands of frames, group the marks.

**Right column, the folder and actions:** a bar for every frame in list order (height is quality, a pink mark means ticked, click to jump), frames to keep, frames marked, exposure time kept, then the actions for the frame and the screen with their keys (Reject, Set as best, Hide the info, All shortcuts), then *Framing*: the cyan box is the shared area and the dashed box is this frame.

- "Kept" is the exposure time of the frames not marked, from the file headers. Above an hour, write it as `2h 14m`.
- With more frames than fit as bars, group them and show the worst quality in each group.
- Moving files is not offered here. Marks are reviewed and moved on the normal screen.

## Shortcuts window

- The `?` key or Shortcuts in the header opens it. `?`, `Esc`, the close button or a click outside closes it.
- It is the one thing allowed to cover the picture on the normal screen, because the user asks for it and it closes at once.
- While it is open, no other shortcut works. Keep the focus inside, and put it back where it was after closing.
- `Esc` closes this window first. A second `Esc` leaves full screen.
- Ignore single-key shortcuts while the user types in a field.

| Key | Does |
| --- | --- |
| Up, Down | Previous or next frame |
| Space | Play or pause |
| R | Reject, again to undo |
| B, held | Show the best frame |
| S | Side by side |
| D | Show or hide details (new) |
| Z | Fit to screen |
| F | Full screen (new) |
| I | In full screen, hide or show the info (new) |
| M | Hide or show the stack markers (new) |
| ? | Shortcuts (new) |
| Esc | Close the window, or leave full screen (new) |

## Building it in this repo

- Follow the root `CLAUDE.md` and `.claude/rules/angular.md`. The HTML here is a reference, not code to paste.
- Use the parts in `libs/ui` first: `text-button`, `icon-button`, `segmented-tabs`, `select`, `pill-badge`, `tooltip`, `header`.
- Use tokens from `libs/theme`. The pages contain some raw hex values. Match them to a token, for example `#8b92a6` is `--db-color-text-dim`. The few tinted row and message backgrounds have no token yet, so add them to the theme.
- Best frame rule: highest score, then smallest star size. A frame the user chose wins until they click it again or it leaves the folder.
- Remember ticks and column widths per the brief. Use `STORAGE_SERVICE_TOKEN`, not `localStorage`. The prototype does not save anything.
- All numbers, dates and the star picture are sample data. Rows 1 to 6 are from the brief and the rest are made up, including "7.2% more". Use the version, the folder name and the counts from the app.
- The tick box has no suite part yet. The one drawn here is a proposal.

## Open question for DB

- Keep the name "Soft", or rename it "Lenient"? The design uses "Soft".
