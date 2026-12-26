# Cullestial design handoff

**Status: WAITING FOR APPROVAL.** Do not implement anything here until DB changes this line to `APPROVED`.

This folder is the design for Cullestial, the sub-frame culling tool. It is always updated in place on the `cullestial-design` branch, so the newest version is always here. It holds no app code.

Live, clickable version (private to DB): https://claude.ai/artifact/Vu8UgPBtkYH6vHEnQmagLB

## What is in the folder

| Path | Use it for |
| --- | --- |
| `briefs/brief-1.md`, `briefs/brief-2.md` | What the app must do. Part 2 adds to part 1 and wins where they differ. |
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

**Not designed yet:** Start, Measuring, a frame that cannot be read, and the narrow window. Do not invent these. Keep what the app has and only apply the suite styles.

## Layout, at 1440 x 900

- Header 48 px, full width: name, version, tagline, keyboard hints, GitHub.
- Picture pane: toolbar 40, picture, one row of 40 below. The picture is as large as it can be: pane width is `min(100vh - 128px, 100% - 676px)`. **Do not add rows above or below the picture.** Picture size is a direct request from DB.
- Divider 7 px.
- Right pane, top to bottom: folder 44, tabs 44, Auto-mark 46, stack advice 60, list, footer 60 with Move.
- List rows are 26 px, header 30 px. At least 20 rows show with everything closed.

## Decisions that are easy to miss

- **Keyboard hints are in the header**, not under the picture as the brief says. This gives the picture the height.
- **Details opens in the right pane, under the list.** It never touches the picture. Six rows of the list stay visible.
- **Only one of Details and About the levels is open at a time.** Opening one closes the other, so the list keeps a usable height.
- **Every Details line is a fixed 27 px with room for the star value**, even when it is empty. Nothing moves while stepping or holding B.
- In each Details line, the standard ("sharp up to 1.27") sits under the label and the star value sits under the number, so the two numbers line up.
- **Fixed widths for buttons and tags that change text:** Play, Side by side, stack markers, About the levels, Set as best, Details, and the tag beside the file name.
- While B is held, the tag space shows "Best frame" in place of "Marked to reject". The list still shows the tick.
- **Three row states use three different signals**, so one row can have all of them: selected is a cyan outline, ticked is a pink box and pink row, best is a star and a green `#` cell (plus a faint green row when it is not ticked).
- **Why is cut to one line**, with the full text on hover. Details always has room for the full text.
- File is the last column and needs a sideways scroll at 1440 px. The file name of the selected frame is always under the picture.
- Under the picture, the start of the file name is what gets cut, never the date and number.
- Labels say what a button will do next: Hide / Show stack markers, Show / Hide details, Side by side / Back to list, About the levels / Close the guide.
- Details is disabled in Side by side, because the pane it lives in is hidden.
- Deleting for good is red, outlined, and asks in the pane. Put back is the main action on that tab.

## Building it in this repo

- Follow the root `CLAUDE.md` and `.claude/rules/angular.md`. The HTML here is a reference, not code to paste.
- Use the parts in `libs/ui` first: `text-button`, `icon-button`, `segmented-tabs`, `select`, `pill-badge`, `tooltip`, `header`.
- Use tokens from `libs/theme`. The pages contain some raw hex values. Match them to a token, for example `#8b92a6` is `--db-color-text-dim`. The few tinted row and message backgrounds have no token yet, so add them to the theme.
- Best frame rule: highest score, then smallest star size. A frame the user chose wins until they click it again or it leaves the folder.
- Remember ticks and column widths per the brief. Use `STORAGE_SERVICE_TOKEN`, not `localStorage`. The prototype does not save anything.
- All numbers, dates and the star picture are sample data. Rows 1 to 6 are from the brief and the rest are made up, including "7.2% more stack area".
- The tick box has no suite part yet. The one drawn here is a proposal.

## Open question for DB

- Keep the name "Soft", or rename it "Lenient"? The design uses "Soft".
