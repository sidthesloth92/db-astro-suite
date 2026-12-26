# Design brief, part 2: what is new in Cullestial

This adds to the first Cullestial brief. Everything there still holds. Below is what the app has gained since, and the new states that need designing. Keep the direction already chosen.

## 1. Best frame, and comparing against it (the biggest addition)

To judge a frame, the user compares it with the best frame in the folder.

**Which frame is the best**
- The app picks one by itself: the highest score, and among those the sharpest.
- The user can choose another. Under the picture, beside the file name, is a button "☆ Set as best". On the best frame it reads "★ Best frame". Clicking it there hands the choice back to the app.
- In the list, the best frame has a ★ before its row number and a faint green row tint.

**Flip to it: hold B**
- While B is held, the picture shows the best frame at the same zoom and the same place on the sky. Letting go returns to the selected frame.
- While held, a tag under the picture reads "Best frame". If the selected frame is itself the best, it reads "This is the best frame".
- Nothing may move or resize when B is pressed or released.

**Numbers of both**
- The Details panel always describes the selected frame.
- Under each value it also shows the best frame's value with a ★, wherever the two differ. Example: "Size (FWHM) 1.70 px" and under it "★ 1.07 px".
- While B is held, the ★ values turn green, so it is clear which numbers belong to the picture now on screen.

**Side by side**
- A "Side by side" button in the picture toolbar, and the S key.
- The picture area splits in two: the selected frame on the left, the best frame on the right, with one shared zoom and position. Zooming or dragging either half moves both.
- A heading row sits above the picture, not on it: "This frame 19 Nov 00:59:28" on the left, "★ Best frame 08 Dec 00:10:40" on the right.
- The list pane and the divider are hidden while it is on, so the two pictures use the whole window. The same button or S brings the list back exactly as it was.
- Arrow keys still step the left frame, and R still rejects it.
- The stack box is drawn on the left half only.
- The button is disabled when there is no best frame.

## 2. List changes

- **New "#" column** after the tick box: the row's place in the current sort order (1, 2, 3). The ★ for the best frame sits here.
- **Position tag** under the picture, before the file name: "2 of 22".
- **Shift+click** a tick box to tick every row between it and the last one clicked.
- **Ticks are remembered** per folder, so a reload does not lose them.
- **Sorting** takes the list back to the top.
- **Column edges:** drag to resize, double-click to fit the contents. Widths are remembered.
- **A row now has three independent states:** selected, ticked to reject, and best frame. One row can be all three at once.
- **The Why column holds longer text now.** It lists every fault, worst first, and uses milder words for small ones. Examples:
  - "slightly trailed"
  - "slightly trailed, a touch soft"
  - "slightly soft, a touch trailed, faint trail across frame"
  - "sky glow, slightly soft, slightly trailed"
  - Other mild words: "a little dim", "sky a little uneven", "stars faintly doubled".
  The design must cope with these: wrap, or cut short with the full text on hover.

## 3. Auto-mark: a guide to the levels

After the three level buttons (Soft, Medium, Aggressive) there is a fourth button, "About the levels". It opens a panel directly under that row, above the list, inside the right pane. It never covers the picture. The same button or an × closes it. It is not shown on the Rejected tab.

The panel's text:

> **About the levels**
> Every frame gets a score from 10 (nothing wrong) down to 1. A level ticks every frame that scores under its line. Nothing moves until you press Move.
>
> **Soft** marks 3 and lower, keeps 4 and up
> Use it if you have few frames and want to keep as many as you can. Marks only clear damage: cloud, something in front of the frame, clear trailing, badly out of focus.
>
> **Medium** marks 5 and lower, keeps 6 and up
> Use it if you want a balance. A good start for most folders. Also marks frames with one clear fault. Keeps frames that are a little soft or have a faint trail.
>
> **Aggressive** marks 7 and lower, keeps 8 and up
> Use it if you have plenty of frames and want the sharpest, roundest stars. Marks every frame with a fault you can find at high zoom: any trail, softness, thin cloud or sky glow.
>
> Not sure? Start with Medium. A stricter level gives sharper, rounder stars. A milder one keeps more frames, which gives a smoother picture with less noise.

The "Use it if" sentence is the important one in each level and should stand out. The mildest level may be renamed from Soft to Lenient.

## 4. Stack markers button

The "Stack area" checkbox is gone. In its place, at the right of the picture toolbar:
- the text "Stack area 90.1% of a frame", and
- a button that says what it will do: "Hide stack markers" while the cyan box and green band are showing, "Show stack markers" while they are hidden.

The button keeps one width for both labels so the toolbar does not shift. While the markers are hidden, the advice line drops the words "(the green band)".

## 5. Keyboard

The hint line under the picture now reads:
↑ ↓ step, Space play, R reject (again to undo), B hold for the best frame, S side by side, Z full detail, wheel zoom, drag pan.

## 6. Details panel: the full list now

Two lines are new: "Size by the glow of the stars" and "Faint edge of stars stretched by". Suggested groups:

- **Verdict:** Quality, Why, Filter
- **Stars:** Stars, Size (FWHM), Size by the glow of the stars, Size across frame, HFR, Trail (eccentricity), Stars stretched by, Faint edge of stars stretched by, Stars doubled
- **Sky:** Clear, Clear against its night, Sky, Sky unevenness, Sky glow, Noise, Trail across frame
- **Framing:** Off centre, Rotation, Out of frame, Meridian
- **Other:** Worth, Altitude

Many values carry their standard. Examples:
- "Size (FWHM): 1.31 px (4.1 arcsec), sharp up to 1.27"
- "Size by the glow of the stars: 1.80 px, sharp up to 1.27"
- "Faint edge of stars stretched by: 0.95 px, round up to 0.60 px"

Each line may also carry the best frame's value (section 1), so leave room for a second value.

## 7. A longer message

When the browser withdraws its permission, the app shows a three-sentence message that must be readable in full:

"Chrome has stopped letting Cullestial change files in this folder. Click the button again and choose to allow it when Chrome asks. If Chrome does not ask, open the folder again with Other folder. Your saved measurements are kept."

## New states to design

1. Main review screen with the best frame marked in the list (★ and tint), one row selected, three rows ticked, and the "☆ Set as best" button under the picture.
2. The same screen while B is held: "Best frame" tag, Details open with the ★ values in green.
3. Details open, showing both frames' values.
4. Side by side, using the whole window, with the heading row above the two pictures.
5. Auto-mark row with "About the levels" open.
6. Picture toolbar with the markers hidden ("Show stack markers").
7. A list with several long Why texts.
8. The permission message.

## Sample rows

| # | Taken | Quality | Why | Size | Trail | State |
|---|---|---|---|---|---|---|
| 1 | 08 Dec 00:05:39 | 8 | a touch soft | 1.43 | 0.51 | |
| ★ 2 | 08 Dec 00:10:40 | 10 | | 1.07 | 0.48 | best frame |
| 3 | 08 Dec 00:20:42 | 7 | slightly trailed, a touch soft | 1.35 | 0.47 | selected |
| 4 | 17 Dec 22:31:40 | 6 | slightly soft, a touch trailed | 2.09 | 0.31 | |
| 5 | 18 Dec 22:38:08 | 4 | slightly trailed, a touch soft | 1.55 | 0.67 | ticked |
| 6 | 18 Dec 23:23:17 | 1 | trailed, soft | 2.84 | 0.85 | ticked |

## Rules, in addition to the first brief

- Nothing covers the picture: the guide, the headings for side by side and every tag sit outside it.
- Nothing shifts when B is pressed, when the markers are hidden, or when the guide opens (the list simply starts lower).
- A button that switches something on and off says in its label what it will do next. Do not rely on a pressed colour alone.
- Help text tells the user what to choose, not how the measuring works.
- Plain, short wording. Never use em dashes.