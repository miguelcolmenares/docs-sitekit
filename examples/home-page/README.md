---
order: 2
---

# A home page with every section

A home page with all its sections: the hero with two actions and the compatibility row, the numbers under it, the feature cards and the Markdown demo.

The keys come from [Identity and the home page](../../docs/options-identity.md): [the hero](../../docs/options-identity.md#the-hero), [the compatibility row](../../docs/options-identity.md#the-compatibility-row), [feature cards](../../docs/options-identity.md#feature-cards), [numbers under the hero](../../docs/options-identity.md#numbers-under-the-hero) and [the Markdown sample](../../docs/options-identity.md#the-markdown-sample).

```json title="sitekit.config.json"
{
  "site": {
    "name": "Acme",
    "description": "Acme runs background jobs for your app.",
    "url": "https://acme.example",
    "base": "/acme/",
    "repository": "https://github.com/acme/acme",
    "license": "MIT",
    "installCommand": "npm install acme"
  },
  "hero": {
    "badge": "Beta",
    "title": "Background jobs without the babysitting.",
    "lede": "Queue a job, and Acme retries it until it works.",
    "primary": { "label": "Get started", "href": "/docs/getting-started/" },
    "secondary": { "label": "Source", "href": "https://github.com/acme/acme" },
    "compatibility": {
      "label": "Your own components can be",
      "base": { "name": "Astro", "icon": "brand:astro", "href": "https://astro.build" },
      "items": [
        { "name": "React", "icon": "brand:react" },
        { "name": "Svelte", "icon": "brand:svelte", "href": "/docs/svelte/" }
      ]
    }
  },
  "stats": [
    { "value": "12 ms", "label": "Median start", "note": "Measured on the example app." },
    { "value": "0", "label": "Dependencies" },
    { "value": "MIT", "label": "License" }
  ],
  "features": [
    {
      "icon": "zap",
      "eyebrow": "Fast",
      "title": "Jobs start in milliseconds",
      "text": "A worker picks a job up as soon as it is queued."
    },
    {
      "icon": "shield-check",
      "eyebrow": "Safe",
      "title": "Retries with a limit",
      "text": "A job that keeps failing stops, and says why."
    },
    {
      "icon": "brand:github",
      "eyebrow": "Open",
      "title": "The code is public",
      "text": "Read it, fork it, send a fix."
    }
  ],
  "demo": {
    "samples": [
      {
        "label": "Heading and list",
        "title": "docs/getting-started.md",
        "file": "samples/getting-started.md"
      },
      {
        "label": "Callout and link",
        "title": "docs/callouts.md",
        "file": "samples/callouts.md"
      },
      {
        "label": "Code block",
        "title": "docs/code-blocks.md",
        "file": "samples/code-blocks.md"
      }
    ]
  }
}
```

The `demo` section reads three Markdown files from the site folder, so create `samples/getting-started.md`, `samples/callouts.md` and `samples/code-blocks.md` next to `sitekit.config.json`, or take the `demo` key out. The `stats` list takes two to five items, and the `demo` list three or four. A page you link from the hero, such as `/docs/svelte/`, must exist in your site.
