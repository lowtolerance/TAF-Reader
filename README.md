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
| Presentation | T theme, M margins, F focus, arrows pan wide art |
| Help and return | ? and Q |

Supports UTF-8 with CP437 fallback, TXT, NFO, ASC, DIZ, static logs, Markdown, HTML text extraction, unencrypted EPUB, ZIP issues containing supported text articles, RSS and Atom. ANSI uses an 80-column CP437 canvas with basic SGR, cursor movement and clear-screen support. Links are inert. No scripts, external resources or archive entries are executed. Limits include 8 MiB files, 2 MiB feed downloads, 100 feed items, 2 MiB per archive chapter, 8 MiB combined archive text, 4096 art rows and 64 marks per title. Bookmarks use chapter index and text offset. Replacing a book with a reordered edition can move them.

Import DocumentView from taf-reader/view. Construct with {text} and an optional source offset, call layout(width), then move(delta), seek(offset) or find(query). Paint rows.slice(top, top + height). Reflow retains the logical anchor. The reader export accepts a TAF view with services.library. See library.js for the storage contract.


## TAF 1.6 client support

Use `npm start -- --detect` at an interactive terminal to negotiate capabilities once.
Startup stays passive by default. Choose `--ansi` instead for keyboard-only CP437
or add `--keyboard-only` to disable pointer input. Add `--client-report` for a
redacted JSON report on stderr after exit. Use a literal `--` before filenames
matching options. Audio, file access and network permissions remain independent.
The vendored runtime source is pinned in `vendor/TAF-REVISION`. Embedded hosts
own their connection and should supply the scoped TAF app view directly.

### Local terminal settings

Pass `--bytes-per-second=2400` to give TAF an estimated **byte** budget per second. The session updates its suggested frame rate from actual writes and drain pressure. This is a rendering hint, not a transfer limit. `--reduced-motion` sets the caller's motion preference. Both work with passive `--ansi` and with opt-in `--detect`. Use `--` before literal filenames that resemble options. The offline terminal subset is pinned in [TAF-REVISION](vendor/TAF-REVISION).
