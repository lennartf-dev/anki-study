# Grove

A local flashcard app for macOS 14 or newer. It uses Cocoa, WebKit and SQLite with no third-party package manager.

## Build and run

Install Apple's Command Line Tools, then run these commands from the repository folder.

```sh
bash build.sh
open Grove.app
```

The build produces a locally signed app. Move it to Applications if desired.

## Study

Choose **Import Anki deck** and select a legacy .apkg file. In Anki, enable **Support older Anki versions** and include media when exporting. Each file becomes a deck with a section filter for its original subdecks. You can also create your own cards. Search and expand cards in a deck to preview answers.

Press Space to reveal an answer and 1–4 to rate it. Again schedules a review in one minute. Hard, Good and Easy start at one, three and five days. Each session covers the cards due at its start. Return to the deck for newly due cards. Activity shows review counts for the last seven days.

## Data and limits

Keep backups of the entire `~/Library/Application Support/Grove` directory, including media. Deleting a deck removes its local progress. Grove leaves the original package untouched and starts a fresh schedule. There is no AnkiWeb sync.

The importer reads collection.anki2 and collection.anki21 packages with a JSON media index. It uses the first two fields as question and answer, appends extra fields, and handles basic reversed cards and simple first-field cloze deletions. Common HTML formatting, local images and sound tags are supported. Custom templates, scripts, styling, image occlusion, nested clozes and compressed collection.anki21b packages are unsupported. Large imports are limited to 1 GB expanded and approximately 128 MB per file.

## Test

Run `bash smoke.sh` in a graphical Mac session to build and exercise a separate test copy under .build. To check a package without changing the library, run `Grove.app/Contents/MacOS/Grove --test "/path/to/deck.apkg"`.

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
| Review | ⇧A | Toggle auto advance. Shows the answer, then grades Again on timeout. Adjust seconds with O |
| Browser | ⌘F, ⌘⇧L, ⌘N, ⌘P, Home, End | Find, focus list, next, previous, first, last |
| Focused card | ⌘J, ⌘⇧J, ⌘K, ⌘⇧I | Toggle suspension, burial, mark, show info |
| Focused card | ⌘⇧A, ⌘⌥⇧A, ⌘E, ⌘⇧E | Add tags, remove tags, add card, export |
| View | ⌘+, ⌘−, ⌘0 | Zoom in, out, reset |

Search supports plain text or one of is:due, is:suspended, is:buried, tag:marked, tag:NAME or flag:1 through flag:7. B browses one deck at a time. Click a summary or focus it with the keyboard for card actions. New imports retain Anki note IDs for sibling actions. Cards imported by earlier versions remain independent. Imported fields are edited as HTML. Undo history is in memory, up to 40 entries, and clears on import, deck deletion and restart. Microphone permission is requested only when recording. Grove removes the temporary recording on replacement or normal exit.

Grove implements the standard review bindings and a subset of other Anki controls. It does not provide profiles, AnkiWeb sync, add-ons, template management, full editor formatting, batch browser operations or user-customized keymaps. Filters and review options are simplified. Export excludes media and scheduling.
