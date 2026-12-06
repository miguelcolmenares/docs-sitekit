---
order: 3
---

# Several collections, with groups

Three collections: Docs with groups, Tutorials taken out of the Docs folder, and Examples, which starts without the docs menu.

The keys come from [Navigation and collections](../../docs/options-navigation.md): [collections and groups](../../docs/options-navigation.md#collections-and-groups), [a collection inside another one](../../docs/options-navigation.md#a-collection-inside-another-one), [a docs menu that starts hidden](../../docs/options-navigation.md#a-docs-menu-that-starts-hidden) and [the header menu](../../docs/options-navigation.md#the-header-menu).

```json title="sitekit.config.json"
{
  "site": {
    "name": "Acme",
    "description": "Acme runs background jobs for your app.",
    "url": "https://acme.example"
  },
  "hero": {
    "title": "Background jobs without the babysitting.",
    "lede": "Queue a job, and Acme retries it until it works.",
    "primary": { "label": "Get started", "href": "/docs/getting-started/" }
  },
  "nav": [
    { "label": "Docs", "href": "/docs/" },
    { "label": "Tutorials", "href": "/tutorials/" },
    { "label": "Examples", "href": "/examples/" }
  ],
  "collections": [
    {
      "id": "docs",
      "label": "Docs",
      "dir": "../docs",
      "lede": "Guides and reference for Acme.",
      "groups": [
        {
          "name": "Start",
          "tone": "brand",
          "icon": "rocket",
          "items": ["getting-started", "upgrading"]
        },
        {
          "name": "Reference",
          "tone": "neutral",
          "icon": "book-open",
          "items": ["configuration"]
        }
      ]
    },
    {
      "id": "tutorials",
      "label": "Tutorials",
      "dir": "../docs/tutorials",
      "lede": "Learn by building something."
    },
    {
      "id": "examples",
      "label": "Examples",
      "dir": "../examples",
      "lede": "Working examples you can copy and adapt.",
      "menu": "hidden"
    }
  ]
}
```

A page belongs to the collection with the deepest folder, so the files in `docs/tutorials/` are in Tutorials and not in Docs. Docs has groups, so each of its pages must be in one. The example assumes that `docs/` holds `getting-started.md`, `upgrading.md` and `configuration.md` besides the tutorials, and a page that is in no group fails the build. With `menu` set to `hidden`, a visitor who has not chosen yet sees the pages of Examples without the docs menu.
