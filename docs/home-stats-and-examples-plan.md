<!-- agents-toolkit:planning-doc issue=166 -->

# Plan: home stats (#166) and more examples (#167)

One branch, one pull request, no phases. This file is removed before the docs build, because a file in `docs/` is a page of the Docs collection.

## Problem

- The four stats under the hero (2 themes, 3 phone widths, 4 layers, MIT) say how the kit is built, not what a person gets from it.
- The Examples collection has one page, "Basic site". A person who wants a full home page, several collections or search has to assemble the config from the option pages.

## Changes

### #166

1. `stats` in `template/sitekit.config.json`: 20 Components, 5 CLI commands, 100 Lighthouse on mobile, MIT. The note of a stat is plain text, so command names are written as words.
2. A test reads the config and fails when the component stat differs from the pages of the Components collection (the groups and the files of `docs/components/`), and when the command stat or its note differs from the commands that `sitekit --help` lists.
3. `docs/performance.md` gets a dated section with the measurement behind the 100: the figures of the issue, nothing more.

### #167

1. Five pages in `examples/<slug>/README.md`, each with a complete config in a `json` block, built from documented options only.
2. A test finds every `json` block of every example page and parses it with `parseSiteConfig`, on top of the config of the basic example, so a fragment would also pass.
3. A browser test of the built docs site: the four stats on the home page, and the example pages with their config.

## Testing

`npm run lint`, `format:check`, `typecheck`, `test`, `build:docs` (the tree stays clean), `npm run check` in `template/`, the full `test:e2e`, and a screenshot of the home stats and of one example page.
