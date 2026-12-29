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
