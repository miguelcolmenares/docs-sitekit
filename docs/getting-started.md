---
order: 1
---

# Getting started

Create a documentation site for a repository in a few minutes.

## Requirements

Node 22 or newer. The generated site needs no token and no private registry: every package it uses is public.

## Create the site

Run this in the root of the repository you want to document:

```bash
npx docs-sitekit init
```

It writes `sitekit.config.json` and a `site/` folder, reading the name, description, license and repository from your `package.json` and git remote. Every key you can set in that file is in the [configuration reference](./configuration.md), and [Options by topic](./options.md) shows them in groups, with examples.

## Choose the framework of the components

The components are written in React by default. To have them in Vue or in Svelte, with no React in the site:

```bash
npx docs-sitekit init --framework vue
npx docs-sitekit init --framework svelte
```

The value is `react`, `vue` or `svelte`. Any other value is an error that lists the choices, and nothing is written. The site has the same components with the same props, classes and HTML, and it builds with `npm ci` like any other. A site keeps the framework it was made with: the lock file names it, `add`, `list` and `upgrade` read it from there, and `--framework` is only for `init`. [Components](./components.md#react-vue-and-svelte) lists what a Vue or Svelte site does not have.

## Run it

```bash
cd site
npm install
npm run dev
```

## Where the content comes from

| Source         | Becomes                  |
| -------------- | ------------------------ |
| `docs/*.md`    | Pages under **Docs**     |
| `examples/`    | Pages under **Examples** |
| `CHANGELOG.md` | The **Changelog** page   |

A source that does not exist produces no page and no menu entry. Nothing is invented.

## Make it yours

The site is your code, so you can add to it. [Extending your site](./extending.md) has guides for an interactive page, a collection of your own, a component you changed, new colors, a logo and a layout, a rule for `sitekit check`, prebuilt examples, and a Vue or a Svelte component. Each one is run as a test, so it works on the site that `init` made.

## Publish

Push to the default branch. The deploy workflow builds the site and publishes it to GitHub Pages. See [Deploying](./deploying.md).
