# Alberta terrain and access: first source-reviewed batch (2026-12-01)

Scope: all 518 distinct species + WMU keys in the matched 2024 harvest dataset now have a two-part description: 112 locally reviewed descriptions across 34 WMUs plus 406 explicitly labeled regional overviews derived from the official regional season classification and the repository's simplified WMU geometry (latitude/longitude and rounded bounding dimensions). The harvest-key list is not the entire historical draw catalogue. Regional entries are not verified local terrain assessments; refine using official natural-subregion overlays and parcel/route evidence. The provenance JSON separates the two tiers. WMU 300A/B use the parent boundary, explicitly labeled. Controlled military land and special units have separate access warnings. No historical or legal access claims are inferred from a species record.

The two paragraphs use the existing `Terrain & conditions|||Access & what to expect` contract. Terrain descriptions are broad regional geography, not measured elevation, land cover percentages or animal distributions. PLUZ associations are from the 2026 hunting regulations; statements apply only where the legal boundaries overlap. Habitat context is general species ecology, not evidence of current presence or a location recommendation. No route is guaranteed open. Historical units outside the matched harvest list remain unfilled until specifically reviewed. Sources do not establish access across every parcel. Local topographic and ownership review is a future refinement.

## Sources
- [Official WMU maps and legal descriptions](https://www.alberta.ca/wildlife-management-units)
- [2026 hunting regulations: restricted areas and PLUZ-to-WMU associations](https://www.albertaregulations.ca/huntingregs/genregs.html)
- [Official WMU series and regional classifications](https://www.albertaregulations.ca/huntingregs/season-wmus.html)
- [Public land recreation maps](https://www.alberta.ca/public-land-recreation-maps)
- [Agricultural public land user responsibilities](https://www.alberta.ca/recreation-on-agricultural-public-land-user-responsibilities)
- [Livingstone–Porcupine Hills land footprint plan](https://www.alberta.ca/livingstone-porcupine-hills-land-footprint-management-plan)
- [Bighorn Backcountry maps](https://www.alberta.ca/bighorn-backcountry-overview)
- [Natural regions and subregions data](https://open.canada.ca/data/en/dataset/ee40ba5f-5bbb-431e-86b9-63a818e0c8d3) (spatial intersections completed in the follow-up audit)
- https://www.alberta.ca/athabasca-ranch
- https://www.alberta.ca/blackstone-wapiabi
- https://www.alberta.ca/brule-lake
- https://www.alberta.ca/cataract-creek-snow-vehicle
- https://www.alberta.ca/coal-branch
- https://www.alberta.ca/dormer-sheep
- https://www.alberta.ca/ghost
- https://www.alberta.ca/holmes-crossing
- https://www.alberta.ca/job-cline
- https://www.alberta.ca/kananaskis
- https://www.alberta.ca/kiska-willson
- https://www.alberta.ca/livingstone
- https://www.alberta.ca/panther-corners
- https://www.alberta.ca/porcupine-hills
- https://www.alberta.ca/sibbald-snow-vehicle
- https://www.alberta.ca/whitecourt-sandhills

WMU geography checked against the repository's simplified WMU geometry parts. These summaries are planning context and never a substitute for current official regulations or parcel-level access confirmation. No proprietary data or restricted wildlife-sensitivity polygons were imported.

## Additional verified references
- https://www.albertaregulations.ca/huntingregs/season-wmus.html
- https://www.albertaregulations.ca/huntingregs/wmu100.html
- https://www.albertaregulations.ca/huntingregs/wmu200.html
- https://mywildalberta.ca/hunting/hunting-draws/cfb-wainwright-ungulate-hunt.aspx
- https://mywildalberta.ca/hunting/advisories-corrections-and-closures.aspx
- https://geospatial.alberta.ca/mimas/rest/services/gstplanning/alberta_natural_regions_and_sub_regions/FeatureServer/1 (alternate catalogue; spatial audit uses the Titan source below)

## Completed ecological overlay and active-card coverage

The follow-up supersedes the first-batch terrain scope above: 542 distinct keys cover all 479 species/area pairs across 711 historical draw cards plus 63 archival keys. The first 112 locally researched entries retain their content; 406 regional entries now use actual ecological-area overlaps. Twenty-three additional keys use verified unions of matched 2026 draw-choice polygons. Elk 300 uses parent-WMU context because four historical choice IDs were not matched. The existing 300A/B archival entries also use parent context. The data do not represent current draw odds or season eligibility.

The [official 2005 natural-subregion service](https://geospatial.alberta.ca/titan/rest/services/biota/natural_subregions_alberta_2005/FeatureServer/0/query) returned 420 polygons spanning 21 subregions. All 189 distinct WMUs passed coverage checks after intersection in EPSG:3400; source geometries were generalized to 0.001 degrees. Values are approximate classification-area shares, not current vegetation cover, elevation measurements or animal density. Provenance retains the complete profile, source SHA-256 and unmatched choice identifiers. Local access still requires independently checking parcels, official restrictions and route status.

Reproducible read-only audits: [WMU audit](https://github.com/jamiegazzola/HuntSmartCanada/actions/runs/46701995146), [choice audit](https://github.com/jamiegazzola/HuntSmartCanada/actions/runs/46702413648). No additional production deployment was required for the audits.

## 2026 catalogue completion
Added 17 missing active pairs: 11 goat choices and two bison choices using the published 2026 draw booklet maps (pages 32 and 40–41), plus four parent-WMU ecological descriptions using the existing verified overlays. Goat descriptions are qualitative choice-map interpretations, not new ecological polygon intersections; bison context is based on parent WMUs 536/539 and the published zone exclusions. The importer now fails when an active pair lacks a write-up. The source catalogue has 728 cards and 496 distinct active pairs; 559 descriptions include 63 archival pairs.
