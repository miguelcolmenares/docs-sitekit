---
order: 6
---

# Analytics and the build checks

Google Tag Manager on every page, and a choice of which content findings stop a publish and which are only warnings.

The keys come from [Analytics](../../docs/options-analytics.md) and from [Content checks and publishing](../../docs/options-checks.md): [how serious each finding is](../../docs/options-checks.md#how-serious-each-finding-is) and [where it is published](../../docs/options-checks.md#where-it-is-published).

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
  "analytics": {
    "provider": "gtm",
    "id": "GTM-XXXXXXX"
  },
  "check": {
    "links": "error",
    "anchors": "error",
    "images": "error",
    "duplicateHeadings": "off"
  },
  "deploy": {
    "target": "github-pages",
    "repositoryVisibility": "public"
  }
}
```

Replace `GTM-XXXXXXX` with the container ID of your own account. The `id` must start with the prefix of its provider, and the kit does not ask the visitor before it loads the script. Under `check`, a finding set to `error` makes `sitekit check` exit with 1, so a pipeline that runs it stops. A kind that you leave out keeps its default. `repositoryVisibility` is for a runner where `gh` cannot tell whether the repository is public.
