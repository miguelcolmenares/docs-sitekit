---
title: ItemCard
description: "ItemCard and CardGrid for catalogs."
---

# ItemCard

## About

A link card for a catalog: an optional icon tile, an optional badge, a title in mono type, a description and a hint, in a `CardGrid` that has explicit tracks so columns line up.

With an `icon`, the card is a row: a square tile at the left (56 px on a phone, 80 px from `md`) and the text beside it. The icon is a lucide icon or a brand logo, in `fg-muted` on `surface-2`, and it reaches 3:1 on the tile in both themes. The description is cut to two lines on screen, so the cards of a row have the same height, and the title wraps anywhere, so a long name such as `SourceToHtml` never pushes the page sideways at 320 px. Without a `hint` the card has no foot row, only the arrow at the end of the title. A card without an `icon` is the same as before, and an index of a collection uses the tile for the pages that are in a group, with the icon of the group (see [Navigation and collections](../options-navigation.md#collections-and-groups)). Set `tiles` on the `CardGrid` of cards with a tile: two columns from `md` and three from `2xl` (1536 px). Any other attribute of a link, such as the `data-` attributes that [`CatalogFilter`](./catalog-filter.md) reads, goes to the link.

## Anatomy

```text {2,4}
<CardGrid>
  <ItemCard>            repeats, one for each link
    <ToneBadge />       optional, drawn by the badge prop
  </ItemCard>
</CardGrid>
```

## Accessibility

- The whole card is one link, so a screen reader reads the badge, the title, the description and the hint as the name of the link.
- The arrow and the tile are `aria-hidden`: the tile is decoration, and the name of the link is its text.
- The description is cut only by CSS (`line-clamp-2`), so a screen reader reads all of it.
- The title is an `h3`, so put the grid under a heading of level 2.
- The grid is one column on a phone, two from `md` and three from `lg` (from `2xl`, 1536 px, with `tiles`), and a card never needs a sideways scroll.
- The whole card is the link and the focus ring is on the card, not on the tile.

## Source

- [`item-card.tsx`](../../template/src/presentation/components/site/item-card.tsx)
