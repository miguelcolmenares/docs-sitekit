---
order: 5
---

# Brand logos, the edit link and the last-updated date

Brand logos in the feature cards and in a footer link, an "Edit this page" link at the foot of each page, and the date of the last change of its file.

The keys come from [Brand logos](../../docs/options-brand-logos.md), [Edit link and dates](../../docs/options-edit-link.md) and [Navigation and collections](../../docs/options-navigation.md#links-in-the-footer).

```json title="sitekit.config.json"
{
  "site": {
    "name": "Acme",
    "description": "Acme runs background jobs for your app.",
    "url": "https://acme.example",
    "repository": "https://github.com/acme/acme"
  },
  "hero": {
    "title": "Background jobs without the babysitting.",
    "lede": "Queue a job, and Acme retries it until it works.",
    "primary": { "label": "Get started", "href": "/docs/" }
  },
  "features": [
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
    },
    {
      "icon": "brand:npm",
      "eyebrow": "Install",
      "title": "One command",
      "text": "Add it from the npm registry."
    }
  ],
  "footer": {
    "links": [
      {
        "label": "npm",
        "href": "https://www.npmjs.com/package/acme",
        "icon": "brand:npm",
        "external": true
      }
    ]
  },
  "editLink": {
    "enabled": true,
    "branch": "main"
  },
  "lastUpdated": { "enabled": true }
}
```

A logo is written as `brand:<slug>`, and a slug that the kit does not ship fails the build. The edit link is built from `site.repository`, so it needs that key. The date is read from git when the site is built, so the build needs the whole history: set `fetch-depth: 0` in the checkout step of the workflow.
