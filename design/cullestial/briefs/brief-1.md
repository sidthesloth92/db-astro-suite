# Design brief: Cullestial

## What it is
Cullestial is a desktop web app for astrophotographers. A night of imaging produces hundreds of separate exposures ("frames") of one target, which are later combined ("stacked") into one picture. Bad frames (cloud, trailed stars, poor focus) hurt the result, so they must be found and removed first. That is called culling.

The user picks a folder. Cullestial measures every frame, scores it from 1 to 10, says in plain words what is wrong, and lets the user look through the frames and move the bad ones aside. Everything runs in the browser and nothing is uploaded.

It is part of DB Astro Suite, a family of dark, space-themed tools.

## Who uses it, and how
A hobbyist at a large monitor, often with 100 to 3,000 frames in a folder. Their loop:
1. Pick a folder and wait for measuring.
2. Sort by Quality or another column.
3. Step through frames with the arrow keys or play them like a film, watching for changes.
4. Tick bad frames by hand, or let Auto-mark tick them.
5. Move ticked frames to a "Rejected" subfolder.

## What to design
A redesign of the whole app that feels calm, precise and fast. Existing culling tools are powerful but cluttered, so simplicity is the main reason this one exists. Keep all the features below. You are free to rethink layout, grouping, hierarchy and component styling.

Problems to solve:
- The list has 9 columns plus a tick box. Quality and Why should stand out, with the raw numbers quieter.
- Too many small controls have equal weight. Make the main path obvious: review, mark, move.
- The Details panel has about 22 values. Group them so they can be scanned.
- The stack area idea (below) is new to most people. Make it understandable at a glance.

## Screens and states (desktop, 1440 x 900 first)
1. **Start.** Title "Cull your sub-frames", a short explanation, a "Pick a folder" button, and three notes: files stay on your computer; rejected frames are moved to a Rejected subfolder; the browser will ask for permission to edit the folder. Variant: "This browser cannot open folders. Open this page in Chrome or Edge on a computer."
2. **Measuring.** The list fills in as results arrive. Status "Measuring 48 of 122", then "Comparing framing". Unfinished cells show "…".
3. **Main review screen.** The most important one. Details closed, 3 frames ticked.
4. **Main review screen with Details open.**
5. **Zoomed in** at 100%, stars large.
6. **Rejected tab.** Tick frames, then "Put 3 back" or "Delete 3 for good". Deleting asks first: "Delete 3 frames for good? They will not go to the Trash and cannot be brought back."
7. **Messages.** Success: "Medium: marked 14 of 122 frames. Review them, then move them." Also an error with a Dismiss button, and a frame that cannot be read.
8. **Narrow window** (under 900 px): picture above the list.

## Main screen content

**Header:** the name CULLESTIAL with CULL in the accent colour, version, tagline "Sub-frame culling", GitHub link.

**Picture pane (left)**
- Controls: Play / Pause, speed (Slow, Medium, Fast), zoom percentage, Fit, 100%, and a "Stack area" checkbox with "80.9% of a frame" beside it.
- An advice line with a button: "Remove this and 5 more to get 13.4% more stack area (the green band)." and "Mark these 6".
- The frame: a dark star field. Wheel zooms, drag pans.
- File name, a "Marked to reject" tag when ticked, a Details toggle, and keyboard hints: up/down step, Space play, X mark, Z full detail.

**Draggable divider** between the panes.

**List pane (right)**
- Folder name, with Rescan, Measure again and Other folder.
- Tabs: Frames (122), Rejected (16).
- Main action: "Move 3 to Rejected". Disabled when nothing is ticked.
- Auto-mark: Soft (scores 3 or lower), Medium (5 or lower), Aggressive (7 or lower). Also Clear marks.
- "Compare within" dropdown, shown only when the folder mixes filters or camera settings.
- A sortable table with resizable columns, a select-all box and a tick box on each row. Selected and ticked are different states, and one row can be both.

**Columns**
| Column | Meaning |
|---|---|
| File | File name, often long |
| Taken | Date and time |
| Quality | 10 (best) to 1. Green for 8 to 10, orange for 5 to 7, red below |
| Why | Main fault in plain words, blank when fine |
| Size | Star width in pixels, bigger is softer |
| Trail | 0 is round, towards 1 is stretched |
| Clear | Starlight getting through, drops with cloud |
| Stars | Stars found |
| Worth | What the frame adds to the stack, against the best frames |
| Out of frame | How much of it lies outside the usual framing |

**Stack area.** Frames never point at exactly the same spot, and a stack only keeps the area they all share. One badly framed picture therefore shrinks the final image, even if it is perfectly sharp. The app draws a cyan box for the area kept now and a green band for what would be won back by removing the suggested frames. Quality and framing are separate: a frame can score 10 and still be worth removing.

**Details groups to start from**
- Verdict: quality, why, filter
- Stars: count, size, size across frame, HFR, trail, stretch in pixels, doubled stars
- Sky: clear, clear against its night, sky level, unevenness, glow, noise, trail across frame
- Framing: off centre, rotation, out of frame, meridian flip
- Other: worth, altitude

Many values carry their standard, for example "1.42 px (4.4 arcsec), sharp up to 1.87".

## Sample data
Folder: NGC 1893. File names look like `Light_NGC 1893_60.0s_Bin1_533MC_gain100_20261116-224110_-10.0C_0014.fit`.

| Taken | Quality | Why | Size | Trail | Clear | Stars | Worth | Out of frame | Ticked |
|---|---|---|---|---|---|---|---|---|---|
| 16 Nov 22:41:10 | 10 | | 1.42 | 0.41 | 99% | 1,284 | 97% | 0.4% | |
| 16 Nov 23:14:02 | 9 | a touch trailed | 1.47 | 0.58 | 98% | 1,251 | 93% | 0.6% | |
| 16 Nov 23:58:47 | 6 | slightly trailed | 1.55 | 0.72 | 96% | 1,198 | 88% | 13.0% | |
| 30 Nov 21:20:33 | 5 | thin cloud | 1.50 | 0.44 | 74% | 873 | 49% | 0.9% | |
| 30 Nov 21:52:09 | 1 | cloud | 1.94 | 0.52 | 31% | 212 | 8% | 1.1% | yes |
| 30 Nov 22:37:51 | 3 | stars doubled | 1.49 | 0.47 | 68% | 1,102 | 44% | 0.7% | yes |
| 2 Dec 01:05:26 | 10 | | 1.40 | 0.39 | 99% | 1,301 | 98% | 15.1% | selected |
| 2 Dec 01:44:18 | 2 | trailed | 2.10 | 0.91 | 95% | 940 | 71% | 1.3% | yes |

Other Why words: soft, sky glow, blocked, hazy night, no stars, bright trail across frame, does not line up.

## Visual style
Dark only. The interface must stay dimmer than the picture so faint detail can be judged. Use neon accents sparingly.

- Backgrounds: #05060A page, #0B0E16 panel, #11151F raised, #171C28 highest
- Borders: white at 6%, or 10% for stronger ones
- Text: #E0E0E0 main, #8B92A6 dim, #5A6175 faint
- Pink #FF2D95: brand and main action
- Cyan #00E5FF: secondary actions and the stack box
- Green #5AE08A, orange #FF6B3D, red #FF4D5E: verdicts only
- Fonts: Outfit for the interface, Fira Code for numbers (aligned digits)
- Corner radius: 4, 8 and 12 px

## Rules
- Nothing may cover the picture except the stack area drawing. Controls and labels sit outside it.
- The layout must not shift while stepping or playing. Reserve space for text that comes and goes.
- The stack box and advice text are hidden during play, but their space stays.
- Keep the table dense: at least 20 rows visible at 1440 x 900.
- Never rely on colour alone for a verdict. Always pair it with the number or words.
- Moving to Rejected can be undone, so it should feel safe. Deleting for good should look clearly different.
- Everything works from the keyboard, with visible focus.
- Use plain, short wording. Never use em dashes.

## Deliver
Start with the main review screen in two different layout directions. Once one is chosen, design the other states in that direction.