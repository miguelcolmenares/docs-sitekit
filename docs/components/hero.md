---
title: Hero
description: "Badge, headline, lede, command, actions and an optional framework row."
---

# Hero

## About

The first screen of the home page: a badge, a headline, a lede, a command to copy and up to two actions. The copy button of the command hydrates when it scrolls into view, and nothing else in the component runs JavaScript.

- The command box is as wide as its command, with the text centered, and never wider than the page. A long command still scrolls inside the box. It is done with the classes the hero passes to [`CommandBox`](./command-box.md) (`w-fit max-w-full [&>code]:text-center`), so the box itself is the same one that the closing band uses.
- The optional `compatibility` prop draws a row at the bottom of the hero: the framework the site is built on, and the names that a sentence talks about, each with a logo. Each item has a `name`, an optional `icon` and an optional `href`, and a name with an `href` is a link, see [the compatibility row](../options-identity.md#the-compatibility-row). Without the prop there is no row.

## Anatomy

```text {1,10}
<Hero>
  <ToneBadge />         optional, drawn by badge
  <h1 />                the title
  <p />                 the lede
  <CommandBox />        optional, drawn by command
  <a />                 the primary action, styled by buttonVariants
  <a />                 optional, the secondary action
  <slot />              your own content, below the actions
  <div />               optional, the row drawn by compatibility
</Hero>
```

## Accessibility

- The headline is the `h1` of the page, so a page that uses `Hero` has no other `h1`.
- The two actions are links styled by `buttonVariants` at the `lg` size, which is 40 px high.
- The grid and the glow behind the text are `aria-hidden`, and they are outside the text, so they do not take part in the contrast of the text.
- The command is a [`CommandBox`](./command-box.md), see its notes for the copy button.
- In the compatibility row the logos are `aria-hidden` and the name is always written next to them. A linked name is underlined and is 44 px high, and the names use the `fg`, `fg-bright` and `fg-muted` tokens, which reach AA in both themes.

## Source

- [`hero.astro`](../../template/src/presentation/components/site/hero.astro)
