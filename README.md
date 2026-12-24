# 2026 Homepage Headlines

Open [index.html](./index.html) directly in a browser with [styles.css](./styles.css) next to it. The three outlet checkboxes use CSS `:has()` to show or hide tiles in modern browsers. No server, browser JavaScript, or credentials are needed.

## Headline source

This is an index of lead stories on the **online** homepages, not a list of every published article. It uses the public News Homepages archives for [The New York Times](https://archive.org/details/nytimes-2026), [CNN](https://archive.org/details/cnn-2026), and [Fox News](https://archive.org/details/foxnews-2026).

The importer uses the archived link text and desktop coordinates. It looks for prominent article links in the upper news area using a layout rule tuned separately for each outlet and spot-checked against archived screenshots. In particular, the CNN rule skips streaming and trending links and separates titles from kickers and summaries; the Fox News rule selects the lead title and first row of article cards, not the photo labels or the TV sidebar. These are layout heuristics, not editorial rankings supplied by the outlets or a manual review of every story.

Each article appears once per outlet, with the wording and local calendar date of its first qualifying capture, not necessarily its publication date. [data/headlines.json](./data/headlines.json) preserves the outlet, capture URL, and headline coordinates. [data/coverage.json](./data/coverage.json) records how many files were listed, read, and yielded lead headlines on each day for each outlet. The page reports dates with no usable capture; even a covered day does not record every homepage change.

## Build

Run from the project directory with Node.js 22 or newer to rebuild from the included data:

```sh
node scripts/build.mjs
```

The script writes [index.html](./index.html). Edit [styles.css](./styles.css) to change the appearance or [scripts/page.html](./scripts/page.html) to change the markup. Only markup changes need a rebuild.

To refresh the source data, run the following with Internet access and `curl`. The fetch command reuses complete downloads in [data/archive](./data/archive/); a full fetch of all three sources is about 470 MiB. To fetch only selected sources, pass their IDs, for example `node scripts/fetch-archive.mjs cnn foxnews`. The import uses all three local caches and replaces the generated headline and coverage data.

```sh
node scripts/fetch-archive.mjs && node scripts/import-archive.mjs
node scripts/build.mjs
```
