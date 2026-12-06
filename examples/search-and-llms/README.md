---
order: 4
---

# Search and llms.txt

Search turned on, and a `llms.txt` map of the site with a Markdown copy of each page.

The keys come from [Search and llms.txt](../../docs/options-search-llms.md), and the pages [Search](../../docs/search.md) and [llms.txt](../../docs/llms.md) say how they work for a reader.

The pages of Examples go under the Optional section of the map.

```json title="sitekit.config.json"
{
  "site": {
    "name": "Acme",
    "description": "Acme runs background jobs for your app.",
    "url": "https://acme.example",
    "installCommand": "npm install acme"
  },
  "hero": {
    "title": "Background jobs without the babysitting.",
    "lede": "Queue a job, and Acme retries it until it works.",
    "primary": { "label": "Get started", "href": "/docs/" }
  },
  "collections": [
    { "id": "docs", "label": "Docs", "dir": "../docs" },
    { "id": "examples", "label": "Examples", "dir": "../examples" }
  ],
  "search": { "enabled": true },
  "llms": {
    "enabled": true,
    "optional": ["examples"],
    "markdownPages": true
  }
}
```

Search is on when the key is missing, so `"enabled": true` only says it out loud. Set it to `false` for a one page site. The example has the collections too, because `optional` names one of them, and an id that is not a collection fails the build. `markdownPages` has an effect only when `enabled` is also `true`.
