# BC GOS local geographic pilot

Use the existing localhost server on port 8080. No preview in this directory has legal boundary clearance. Confirm the current regulation, updates, private access and closure maps independently.

## Reading the results

The nine cases use ten geometries. Elk 7-20 has separate inside and outside estimates. Its outside geometry is the WMU difference for that specific reference, with all other constraints still applicable. Elk 7-42 reference 26 has no mapped Zone B. It must never fall back to Zone A. The red Camelsfoot feature represents an exclusion. It does not establish an opening in the rest of the unit.

The four dashed estimates use the original PDF fills. The transformation uses provincial geographical names and a least-squares similarity fit in BC Albers. Coordinates in the control table refer to the published crops at three pixels per PDF point. The final number in each control disambiguates names using rounded easting. The extra points were excluded from fitting but assisted visual review. Errors reflect landmark discrepancies, including generalization and label placement. They are neither confidence bounds nor recommended buffers.

| Map | Largest check discrepancy | Important limitation |
| --- | ---: | --- |
| F29 Dawson | 2,940 m | The map spans two units. The 6-20 estimate intersects about 13 square kilometres of LEH B. Obtain the scheduled Zone D map and resolve this overlap. |
| B20 Pemberton | 1,862 m | The discrepancy is substantial relative to the width of the valley. Verify the 300 m contour and the official agricultural boundary. |
| H12 Peace | 6,598 m | The agricultural diagram is regional. Its clipped overlap with LEH A has an intersection over union of about 0.886. Obtain the GOS Zone A source before relying on either side. |
| C21 Camelsfoot | 1,245 m | Reconcile road alignments, stream crossings and written coordinates in Schedule 3 before field use. |

The five earlier previews retain their original status. Independent checks use named Freshwater Atlas streams and do not move a polygon to maximize correspondence. The preferred offsets for the two bison previews were 150 m and 300 m south in a coarse scan. Check independent road or park controls before shifting either outline. Sheep 3-17 still has a draft source. Cranbrook crosses units. Elk 7-42 A closely matches the clipped LEH vector.

## Reproduction

Run at the repository root with Python, NumPy, Shapely 2, pyproj, SciPy and PyMuPDF 1.26.5. The scripts cache provincial inputs under ~/Library/Caches/HuntSmart/gos-sources or GOS_MAPS. Use a fresh cache to review a new edition. If hashes change, recheck the crop, path and controls before changing the manifest.

1. Run python3 scripts/audit-gos-references.py to compare the partial rows with BC Laws. Review the correction page manually as well.
2. Run python3 scripts/register-gos-diagrams.py without flags to check sources and geometry. Run python3 scripts/verify-gos-paths.py to compare the four paths against the actual PDFs.
3. Run python3 scripts/register-gos-diagrams.py --write to update zones.json, registration.json and the embedded collection. This retains the five earlier features. The historical extraction script is not a full rebuild.
4. Run python3 scripts/check-gos-streams.py and node scripts/inventory-gos-boundaries.cjs. Inventory entries are schedule and reference records, not counts of unique polygons. Review mixed clauses before assigning geography. Unmatched records and source exceptions can overlap.
5. Run node scripts/refresh-local-gos.cjs and node scripts/test-gos-zone-pilot.cjs. Also run test-bc-current-gos.cjs and test-map-sidebar-context.cjs with Node.
6. Run the three Node browser scripts browser-gos-registration.mjs, browser-gos-layers.mjs and browser-gos-discovery.mjs under scripts sequentially. They use local Chrome and simulated mobile touch. The application stays on port 8080.

For each future boundary, record a stable geometry identifier, legal reference, source edition and hash, applicable units, species, class, eligibility, dates and inclusion or exclusion. Keep uncertain associations out of production. Check independent landmarks across the footprint, shared edges, excluded areas and alternate seasons before promotion.

## Province-wide source census

Run `bash scripts/refresh-gos-coverage.sh --refresh` to download current provincial sources, rebuild the inventory and dashboard, and run local tests. Omit --refresh for cached processing. Use Node 22, Chrome and Python with PyMuPDF. Open http://localhost:8080/gos-coverage/ and select Review queue. The local page is generated separately from public application assets. Rebuild after replacing site/.

Each collection uses a different counting unit. Season links are partial references paired with units. The review queue groups unresolved pairs by source. The WMU collection counts distinct species and unit combinations from schedule rows alone. Regional IDs include caption and cross-reference matches. Legal text uses a keyword scan that can miss tables, images, indirect cross-references and rules spanning paragraphs. Neither count proves complete geographic coverage.

The latest nonempty record diff is in ~/Library/Caches/HuntSmart/gos-sources/last-census-changes.json. A changed PDF hash requires edition review even if extracted captions look the same. The census never changes the season extract or authorizes new map geometry.

## Expanded local coverage

The nine original examples remain the baseline regression fixtures. The local refresh embeds expanded.json only in the local bundle. The review dashboard counts 37 reference and WMU pairs from the partial rows. Of these, 27 link to research previews, nine refer to WMUs named separately from the restricted clause, and one has only its regional source. These counts do not include all provincial closures or certify any boundary.

To regenerate, populate the cached regional PDFs using the census and run scripts/expand-gos.py from the repository root with scripts on PYTHONPATH and the same GIS dependencies used above. Then run bash scripts/refresh-gos-coverage.sh and node scripts/refresh-local-gos.cjs. Test scripts/browser-gos-expanded.mjs and scripts/browser-gos-sources.mjs with Node. The local bundle checks regional hashes against the census. Review title, path and reference changes before updating any hash.

- H21 uses the published southern fill. The registration was calibrated against the WMU perimeter and the remainder outside LEH A. The fit overlaps A by approximately 32 square kilometres. Keep this in review.
- H22 and H23 use separate published fills for western and eastern 7-43. A point in Schedule 7 Part 2 section 2(10) falls approximately 8 km outside the provincial unit. Never silently correct the coordinate or treat the drawings as a survey.
- H12 supplies approximate agricultural exclusions for 7-21 and 7-46, and the shared 7-20 deer estimate. Check eligibility separately for youth and class-specific rows.
- F2 failed the 6-9 unit fit. Keep the source link until correct geography is available. No LEH substitution.
- The regional source list joins explicit MU mentions in diagram captions. It includes materials for other species and cannot establish access, current closures or any open season.

### Counting boundary work

The local dashboard at /gos-coverage/ groups synopsis map IDs, Schedule 9 titles and selected regulation paragraphs using review-links.json. Each map ID stays visible, including cross-references. Unmatched titles and written areas receive separate review items. Search Legal text by the IDs inside each item to inspect the linked paragraphs. Review these links again when source identifiers change.

One item may require multiple shapes or share a boundary with another item. Preview coverage counts map IDs with existing geometry. LEH candidates need an edition and boundary comparison before reuse. Neither status certifies a boundary.

Section 19 entries are grouped separately by normalized name. A unique registry name match supplies a potential administrative ID only. Check each subsection, date, exception and partial area against the source before using geometry. Never add this list to the map count or treat it as a blanket closure layer.
