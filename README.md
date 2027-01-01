# Grove

A local flashcard app for macOS 14 or newer. It uses Cocoa, WebKit and SQLite with no third-party package manager.

## Build and run

Install Apple's Command Line Tools, then run these commands from the repository folder.

```sh
bash build.sh
open Grove.app
```

The first build downloads the pinned Zstandard 1.5.7 archive from the upstream GitHub repository, verifies its SHA-256 digest and compiles the decoder. The locally signed app includes the decoder and its BSD license and runs offline. The first build also verifies the SHA-512 digest of ts-fsrs 5.2.3 from npm and bundles its browser build and MIT license. Move Grove to Applications if desired.

## Settings

Open **Settings** (⌘,) for the shared preset or press **O** for the active deck. Select a deck to override individual options. **Inherit** clears that tab’s overrides. **Reset tab** restores the initially transferred values when available, otherwise Grove defaults. Save to apply changes. Limits and order take effect next session. Existing due dates stay intact.

- **Learning** shows a live interval preview. Enter whole steps in minutes, hours or days. **Scheduling** includes classic ease and interval controls or optional FSRS-6 with retention and custom weights. Classic intervals are deterministic and can differ from Anki’s randomized review dates. Switching to FSRS uses existing intervals as an estimate until the card builds memory history. There is no parameter optimizer or custom scheduling script support.
- **Daily limits**, **Display order**, **Burying** and **Easy days** govern regular study. Explicit study plans, exams and custom sessions use their own queues and targets. Activity and regular limits follow the configured rollover. Plans use calendar dates.
- **Audio & timers**, **Review preferences** and **Appearance** control playback, auto advance, time recording, learn ahead, rating keys, counts, search and display.
- **Backups** keeps daily, weekly and monthly snapshots under the local Grove folder after library saves. Each JSON snapshot contains the library and available settings, plans and exams. Media needs a separate backup. Settings are local to this Mac. Importing an apkg does not import profile preferences.

Run `bash smoke.sh --settings` to test settings and graduation in a temporary library.

## Study

Choose **Import Anki deck** and select a modern or legacy .apkg file. Include media in the Anki export. The older-version compatibility option is optional. Each file becomes a deck with a section filter for its original subdecks. You can also create your own cards. Search and expand cards in a deck to preview answers.

Press Space to reveal an answer and 1–4 to rate it. With the default learning steps, Good on a new card schedules 10 minutes. Good again graduates it to the next study day. Regular study brings learning cards back when due. Learn ahead can show them early once other work runs out. Activity shows review counts for the last seven days.

## Data and limits

Keep backups of the entire `~/Library/Application Support/Grove` directory, including media. Deleting a deck removes its local progress. Grove leaves the original package untouched and starts a fresh schedule. There is no AnkiWeb sync.

The importer supports collection.anki2 and collection.anki21 packages with JSON media indexes and modern collection.anki21b packages with Zstandard compression and a protobuf media manifest. Modern media entries are verified against the sizes and SHA-1 checksums in the export. An import can contain up to 1 GiB of expanded content, 128 MiB per file and 100,000 recognized archive entries. The browser shows 60 cards per page. Selecting a parent section includes its descendants.

Grove uses field-based rendering. It supports basic and reversed cards, simple clozes, local images, audio tags, rectangular Anki image occlusion, Image Occlusion Enhanced image masks and specific slide and multiple-choice field layouts. Custom templates, scripts, styling, arbitrary mask shapes and nested clozes are not reproduced. Check unfamiliar note types before relying on them.

## Test

Run `bash smoke.sh` in a graphical Mac session to build and exercise a separate test copy under .build. To check a package without changing the library, run `Grove.app/Contents/MacOS/Grove --test "/path/to/deck.apkg"`.

Run `bash smoke.sh "/absolute/path/to/deck.apkg"` for a full import into an isolated, temporary app library. This test passes the file directly to the import handler, renders the cards, decodes referenced images, reviews a card and checks persistence after reloading. The test removes its temporary folder on exit.

## Keyboard shortcuts on macOS

Press **?** or **F1** for the in-app guide. Shortcuts pause while you type in card fields and search boxes. Escape leaves search. Command+Enter saves a form. Repeated keydown events do not rate cards.

| Scope | Keys | Action |
| --- | --- | --- |
| Navigation | D, S, A, B, T | Decks, overview/start review, add card, browse active deck, activity |
| Decks | /, arrows, Return | Filter by deck name and open a deck |
| Overview | O, C, U | Options, review ahead, unbury |
| Filtering | F, R, E | Build a temporary filter, rebuild, clear (outside a focused card) |
| Files | ⌘⇧I, ⌘E | Import package, export tab-separated text |
| Review | Space or Return | Reveal, then rate Good |
| Review | 1, 2, 3, 4 | Again, Hard, Good, Easy |
| Review | U or ⌘Z, ⌘⇧Z | Undo, redo |
| Review | E, M, I, ⌘⌥I | Edit, more actions, card info, previous card info |
| Review | *, ⌘1 through ⌘7 | Mark note, toggle flag |
| Review | -, = | Bury card, bury note until local midnight |
| Review | @, ! | Suspend card, suspend note. Use the same keys in the browser to resume |
| Review | ⌘⌥N, ⌘⌥E, ⌘⌫, ⌘⇧D | Reset, copy, delete note with confirmation, set due date |
| Review | R or F5, 5, 6, 7 | Replay audio, pause/resume, seek back/forward five seconds |
| Review | ⇧V, V | Record locally for up to 60 seconds, play the last recording |
| Review | ⇧A | Toggle auto advance. Configure delays and actions first with O |
| Browser | ⌘F, ⌘⇧L, ⌘N, ⌘P, Home, End | Find, focus list, next, previous, first, last |
| Focused card | ⌘J, ⌘⇧J, ⌘K, ⌘⇧I | Toggle suspension, burial, mark, show info |
| Focused card | ⌘⇧A, ⌘⌥⇧A, ⌘E, ⌘⇧E | Add tags, remove tags, add card, export |
| View | ⌘+, ⌘−, ⌘0 | Zoom in, out, reset |

Search supports plain text or one of is:due, is:suspended, is:buried, tag:marked, tag:NAME or flag:1 through flag:7. B browses one deck at a time. Click a summary or focus it with the keyboard for card actions. New imports retain Anki note IDs for sibling actions. Cards imported by earlier versions remain independent. Imported fields are edited as HTML. Undo history is in memory, up to 40 entries, and clears on import, deck deletion and restart. Microphone permission is requested only when recording. Grove removes the temporary recording on replacement or normal exit.

Grove implements the standard review bindings and a subset of other Anki controls. It does not provide profiles, AnkiWeb sync, add-ons, template management, full editor formatting, batch browser operations or full keyboard remapping. Filters and review options are simplified. Export excludes media and scheduling.

## Sections and semesters

In a deck, use the arrows to expand or collapse individual branches, or choose **Collapse all**. Click a section name to select it and its descendants. Collapsing a branch keeps the current study selection. The heading and Study button show the active section and due count. **All sections** resets the selection. With a section focused, use Left and Right to collapse and expand, Up and Down to move, and Return to select.

**Split by semester** appears when every card has a path beginning with the deck name followed by a numbered Semester group, with at least two distinct semesters. Confirm the preview to save a backup of the library JSON beside the original and create independent semester decks. The split preserves card data and schedules, shares the original media folder, and keeps any pre-split aggregate review totals on the first semester so Activity counts them once. Deleting the final deck using the folder removes its media. Keep a separate backup of the complete Grove directory.

Run `bash smoke.sh --semesters "/absolute/path/to/library.json"` against an unsplit semester library on APFS to exercise the split on a temporary copy. The test checks card equality, study scope, collapse behavior, backup contents and media availability after removing one test deck.

## Exam Planner

Open **Exam Planner**, enter the exam name and a date in DD.MM.YYYY format or use the calendar, then click **Add exam**. Use **Choose sections** to search and expand multiple decks. Click a branch name to expand it and tick only the subjects or lectures you want. Checking a parent includes all descendants. Uncheck it to narrow the selection. Click **Apply selection** and save the exam. Each link opens that section separately, and **Study** reviews the combined due cards once each. Existing single-section links remain supported. Upcoming exams appear in date order with a countdown. Expand Past exams to view older dates. Edit or delete entries without changing cards or scheduling.

Dates are stored as calendar days in `~/Library/Application Support/Grove/exams.json`. Run `bash smoke.sh --exams` to test manual entry, the picker, editing, date ordering, restart persistence and deletion. Supply an optional second argument pointing to a Grove library.json file to test section links on an isolated copy.

## Daily study plan

Open **Study Plan**. With no linked exams, start in Manual and choose **Add subject**. Expand any deck, check the lectures, then set the subject name and a card count for each lecture. You can also choose lectures directly under an upcoming exam. Use the date arrows to prepare future days. Change lectures or edit counts at any time. Manual targets are saved by day, even when switching modes. Avoid overlapping subject selections on the same day. A manual queue takes due reviews first, then new cards, then early reviews if needed to fill the target. Ratings affect the normal schedule.

Automatic mode uses upcoming exams. The earliest exam takes precedence for shared cards. It schedules due reviews and divides the remaining new cards by the number of calendar days before each exam, rounding up. On exam day any remaining new cards are included. Missed work is recalculated from the remaining cards the next day. Automatic and manual plans are alternatives, with shared progress.

Start each subject separately. A rating counts that card once for the day, including ratings made outside Study Plan. To repeat a card rated Again, return to its deck when due. Plans use local calendar days. Daily settings and manual targets live in plans.json alongside exams.json. Rating progress is part of the library, so undo restores it with the card schedule.

Run `bash smoke.sh --daily` to test pacing, overlaps, manual targets, progress, undo, editing and restart persistence. An optional second argument pointing to a library.json copy enables an additional section picker check.
