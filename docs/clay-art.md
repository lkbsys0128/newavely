# Clay item artwork v2

150 original clay items were individually redrawn at a higher native resolution. The
catalog remains authoritative for ID, silhouette ratio, footprint, depth and seven
inventory frames; placement, clipping, private-room state and DB are unchanged.

- Room and saved profile covers: transparent static WebP per item, with a smaller
  source candidate where useful. Browser chooses by viewport and pixel density.
- Inventory: individually responsive, lazy-loaded thumbnails with existing 12-item paging.
- Detail and Bible collection: individual responsive artwork.
- No dynamic image optimizer, additional API call, scheduled job or database change.
- Manifest records each original atlas crop, source pixel count and encoded size.
  Source art is not artificially upscaled. Some very high-DPR layouts may still
  request more physical pixels than the original source supplies.
- Offline conversion: `node scripts/build-clay-item-art.mjs <approved-cutouts.json>`.
  The JSON maps stable IDs to approved transparent PNG paths. Existing v2 WebPs can
  be reused to rebuild metadata; no source generation runs in CI.
- Preview-only fixtures: `/week-preview?view=room-hd` for enlarged items,
  `/week-preview?view=room-hd-all` for a deliberately excessive 150-item scene.
  No real member data; unavailable on production and excluded from Role Lab.
