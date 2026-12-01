# OpenStreetMap governorate boundaries (`data/osm`)

`governorate-boundaries.json` is one answer of the public Nominatim API, saved unchanged (SHA-256 `6cee0695b175f0601d35efe421620f596e25e57c78ae34952d31a5f8066de569`). **Fetched on 2026-12-01** with:

```bash
curl -G -A 'Qaryati/1.0 (university project)' https://nominatim.openstreetmap.org/lookup \
  -d osm_ids=R4733520,R4733523,R4733524,R4733527 -d format=jsonv2 \
  -d polygon_geojson=1 -d namedetails=1 -d extratags=1
```

| OSM relation                                              | `name:ar`      | `name:en`            | Admin unit (migration 0013) |
| --------------------------------------------------------- | -------------- | -------------------- | --------------------------- |
| [4733520](https://www.openstreetmap.org/relation/4733520) | محافظة جنين    | Jenin Governorate    | `jenin`                     |
| [4733523](https://www.openstreetmap.org/relation/4733523) | محافظة نابلس   | Nablus Governorate   | `nablus`                    |
| [4733524](https://www.openstreetmap.org/relation/4733524) | محافظة قلقيلية | Qalqilya Governorate | `qalqilya`                  |
| [4733527](https://www.openstreetmap.org/relation/4733527) | محافظة طوباس   | Tubas Governorate    | `tubas`                     |

The relation ids were found by searching Nominatim for each name (`q=محافظة نابلس`, ...). The seed picks a boundary by its Arabic name, compared with the governorate the PCBS guide gives (`boundaryFor` in `src/seed/regions/governorate-boundaries.ts`).

## Why the seed needs it

`npm run db:seed:regions` accepts a geocoding suggestion only when it lies in the village's governorate. OpenStreetMap tags the Palestinian governorates `boundary=disputed`, not `administrative`, so Nominatim never puts them in a West Bank address: Burqa (Nablus) is `برقة, منطقة ب, الضفة الغربية`, with the Oslo area but no governorate, and the same search also returns another Burqa near Ramallah. The address cannot tell them apart; testing the suggested point against these polygons can (`containsPoint`, unit-tested with both Burqas).

## Licence

© OpenStreetMap contributors. The data is available under the [Open Database Licence (ODbL)](https://www.openstreetmap.org/copyright). It is used here, unchanged, only to check that a suggested location lies in the right governorate; it is not shown or redistributed by the app.
