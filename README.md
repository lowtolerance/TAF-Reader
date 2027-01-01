# TAF-Reader

Read books, textfiles, feeds and disk magazines in a TAF terminal. Run in an interactive terminal of at least 40 columns and 10 rows on Node 24 or 26. The MIT-licensed TAF runtime subset is included under vendor.

~~~sh
git clone https://github.com/lowtolerance/TAF-Reader.git
cd TAF-Reader
npm ci
npm start -- manual.md novel.epub issue.zip art.ans
npm start -- --subscribe Weekly https://example.org/feed.xml
npm start -- --refresh
npm test
~~~

Replace the example files and URL with your own. Use the direct HTTPS feed URL. Redirects are refused. The newsstand reads RSS and Atom content supplied by the publisher, without fetching linked articles. Subscriptions refresh explicitly. Launch without arguments to reopen your library offline. State, paths and cached feeds live in ~/.taf-reader or TAF_READER_HOME. Use separate directories for separate readers.

| Task | Controls |
| --- | --- |
| Browse | Arrows, PgUp/PgDn, Home/End, mouse wheel |
| Open | Enter or click a selected title |
| Queue | Space toggles, F filters |
| Follow updates | S on the shelf, star indicates changed file |
| Contents and chapters | C, [ and ] |
| Search within the open work | / then text, N for next |
| Bookmark and annotate | B, A then text, J cycles saved marks |
| Browse marks while reading or in contents | K opens bookmarks and notes. Enter jumps, Q returns |
| Manage the selected mark | E edits the note, blank clears the note. X then YES removes the mark |
| Presentation | T theme, M margins, F focus, arrows pan wide art |
| Help and return | ? and Q |

Supports UTF-8 with CP437 fallback, TXT, NFO, ASC, DIZ, static logs, Markdown, HTML text extraction, unencrypted EPUB, ZIP issues containing supported text articles, RSS and Atom. ANSI uses an 80-column CP437 canvas with basic SGR, cursor movement and clear-screen support. Links are inert. No scripts, external resources or archive entries are executed. Limits include 8 MiB files, 2 MiB feed downloads, 100 feed items, 2 MiB per archive chapter, 8 MiB combined archive text, 4096 art rows and 64 marks per title.

New feed bookmarks track the article identifier across refreshes. Missing or
ambiguous articles appear as unavailable and J skips them. Books and older
bookmarks use chapter index and text offset. Reordering those chapters can
move the bookmark. The mark browser works at 40×10 and on larger screens.

Import DocumentView from taf-reader/view. Construct with {text} and an optional source offset, call layout(width), then move(delta), seek(offset) or find(query). Paint rows.slice(top, top + height). Reflow retains the logical anchor. The reader export accepts a TAF view with services.library. See library.js for the storage contract.


## TAF 1.6 client support

Use `npm start -- --detect` at an interactive terminal to negotiate capabilities once.
Startup stays passive by default. Choose `--ansi` instead for keyboard-only CP437
or add `--keyboard-only` to disable pointer input. Add `--client-report` for a
redacted JSON report on stderr after exit. Use a literal `--` before filenames
matching options. Audio, file access and network permissions remain independent.
The vendored runtime source is pinned in `vendor/TAF-REVISION`. Embedded hosts
own their connection and should supply the scoped TAF app view directly.

With `--detect`, a client that supports RBI, such as Relay's experimental build, draws the app from
instructions. Add `--no-rbi` to stay in text, for example to copy from a Relay build without `VIEW1`.
Every other terminal gets the same output as before.

Pass `--bytes-per-second=2400` for adaptive drawing based on an estimated
link speed. File transfers keep their own limits. Use `--reduced-motion`
to set the caller's motion preference. Both work with passive `--ansi`
and with opt-in `--detect`.
