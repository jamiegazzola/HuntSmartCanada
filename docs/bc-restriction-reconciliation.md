# BC geographic restriction reconciliation — province-wide (local, 2026-12-20)

Local research build only. Not deployed. Not a legal determination: check the regulation, synopsis and official maps before hunting.

## Statuses

Each restriction is split into one assignment per WMU, and each assignment gets one status:

- **Verified & mapped**: the text was found in a current official source, the WMU was confirmed, and a shape is drawn from official spatial data.
- **Verified, not mapped**: the text and WMU were confirmed, but no official spatial boundary exists, or it isn't drawn on purpose.
- **Conflicting**: official sources disagree on the WMU, map edition, name or boundary.
- **Unresolved**: the assignment can't be confirmed from the sources checked.

## Sources checked

| Source | State |
|---|---|
| Hunting Regulation, B.C. Reg. 190/84 | Cached consolidation, current to Dec 1, 2026 (last amended Oct 1, 2026, B.C. Reg. 66/2026) |
| Motor Vehicle Prohibition Regulation, B.C. Reg. 18/2024 | Cached consolidation, current to Dec 15, 2026 |
| 2026–2028 regional synopses 1, 2, 3, 4, 5, 6, 7A, 7B, 8 | Downloaded live on 2026-12-20; all nine SHA-256 hashes match the cache |
| BC WFS: WMUs (225), MVPR areas (347), MVPR routes (209) | Live counts match; attributes are identical apart from renumbered OBJECTIDs |
| BC WFS: TANTALIS parks/conservancies, CLAB national parks, Freshwater Atlas named watersheds, BC Geographical Names | Fetched live on 2026-12-20 |
| **Closed Areas Regulation, B.C. Reg. 76/84** | Round 4 (2026-12-21): read from live bclaws (consolidation current to Dec 15, 2026; last amended July 1, 2026 by B.C. Reg. 97/2026); all 253 current sections parsed. B.C. Reg. 97/2026 added Sch 3 s.67 Shaman Island, s.68 Burnt River and s.69 Nisg̱a'a Highway, repealed Sch 5 s.28(7)(d) (Highway 113) and extended Sch 9 s.22 to West Fraser Road in 5-2 and 5-14 (map 9-22t/26). Rounds 1–3 used Internet Archive copies (to Nov 25, 2025) while bclaws returned HTTP 502 |
| Park, Conservancy and Recreation Area Regulation, B.C. Reg. 180/90 | Round 3: archived copy, s.29 current to Apr 21, 2026; Schedule B (546 parks where hunting is allowed) current to Nov 11, 2025. Re-checked on live bclaws 2026-12-21 (current to Dec 15, 2026): last amended Oct 1, 2026 by B.C. Reg. 68/2026, which repealed only s.56(c); s.29 and Schedule B unchanged |
| Ecological Reserve Regulation, B.C. Reg. 196/2023 | Round 3: archived copy, current to Jan 20, 2026 (s.6(2)(j): no hunting without a permit). Re-checked on live bclaws 2026-12-21 (current to Dec 15, 2026): not amended |
| NRCan MRDEM-30 elevation model | Round 3: read for the Ospika River 1 200 m limit (cloud-optimized GeoTIFF, EPSG:3979) |

## Summary

### By category (restriction × WMU assignments)

| Category | Verified & mapped | Verified, not mapped | Conflicting | Unresolved | Total | Distinct restrictions |
|---|---|---|---|---|---|---|
| No hunting | 7 | 120 | 0 | 0 | 127 | 93 |
| No shooting | 0 | 96 | 0 | 0 | 96 | 86 |
| Species-specific | 2 | 1,495 | 6 | 0 | 1,503 | 321 |
| Weapon restriction | 0 | 963 | 0 | 0 | 963 | 64 |
| Vehicle closure · year-round | 334 | 2 | 17 | 36 | 389 | 237 |
| Vehicle closure · seasonal | 162 | 0 | 16 | 9 | 187 | 92 |
| Access route | 204 | 9 | 45 | 11 | 269 | 235 |
| Protected area | 80 | 578 | 9 | 14 | 681 | 554 |
| **All** | **789** | **3,263** | **93** | **70** | **4,215** | **1,682** |

### By region

| Region | Verified & mapped | Verified, not mapped | Conflicting | Unresolved | Total | WMUs |
|---|---|---|---|---|---|---|
| 1 | 18 | 213 | 0 | 2 | 233 | 15 |
| 2 | 30 | 101 | 10 | 0 | 141 | 18 |
| 3 | 101 | 353 | 9 | 25 | 488 | 30 |
| 4 | 262 | 633 | 26 | 23 | 944 | 36 |
| 5 | 102 | 200 | 18 | 9 | 329 | 16 |
| 6 | 32 | 524 | 3 | 1 | 560 | 30 |
| 7A | 106 | 505 | 9 | 7 | 627 | 31 |
| 7B | 80 | 417 | 16 | 0 | 513 | 27 |
| 8 | 58 | 317 | 2 | 3 | 380 | 21 |

### Category × region (verified & mapped / verified, not mapped / conflicting / unresolved)

| Category | 1 | 2 | 3 | 4 | 5 | 6 | 7A | 7B | 8 |
|---|---|---|---|---|---|---|---|---|---|
| No hunting | 0/23/0/0 | 0/1/0/0 | 5/15/0/0 | 0/12/0/0 | 1/19/0/0 | 0/10/0/0 | 0/2/0/0 | 1/18/0/0 | 0/20/0/0 |
| No shooting | 0/12/0/0 | 0/27/0/0 | 0/4/0/0 | 0/12/0/0 | 0/7/0/0 | 0/15/0/0 | 0/5/0/0 | 0/6/0/0 | 0/8/0/0 |
| Species-specific | 0/64/0/0 | 0/54/0/0 | 2/122/0/0 | 0/299/0/0 | 0/83/3/0 | 0/199/0/0 | 0/258/0/0 | 0/260/3/0 | 0/156/0/0 |
| Weapon restriction | 0/43/0/0 | 0/6/0/0 | 0/132/0/0 | 0/288/0/0 | 0/42/0/0 | 0/118/0/0 | 0/167/0/0 | 0/62/0/0 | 0/105/0/0 |
| Vehicle closure · year-round | 16/0/0/0 | 4/0/0/0 | 42/0/2/25 | 73/1/1/3 | 51/0/3/1 | 15/0/2/0 | 56/0/2/4 | 48/0/6/0 | 29/1/1/3 |
| Vehicle closure · seasonal | 1/0/0/0 | 4/0/6/0 | 9/0/4/0 | 84/0/0/9 | 7/0/0/0 | 5/0/0/0 | 42/0/4/0 | 7/0/2/0 | 3/0/0/0 |
| Access route | — | 4/0/1/0 | 39/1/1/0 | 90/1/23/0 | 20/3/11/8 | 10/3/1/0 | 8/0/3/3 | 24/1/5/0 | 9/0/0/0 |
| Protected area | 1/71/0/2 | 18/13/3/0 | 4/79/2/0 | 15/20/2/11 | 23/46/1/0 | 2/179/0/1 | 0/73/0/0 | 0/70/0/0 | 17/27/1/0 |

## The 55 unassigned legal clauses

All 55 are resolved. 54 now have WMUs and 1 is province-wide. Details are in `source-data/bc-harvest/gos-zone-pilot/unassigned-resolutions.json`.

| Method | Clauses |
|---|---|
| Metes-and-bounds paragraph inherits its parent clause's M.U. | 30 |
| Lead-in clause takes the M.U.s of its listed sub-items (for example the s.19 park lists) | 14 |
| Named place located with BC spatial data and the synopsis (Skip Mountain to 6-14, Ospika River watershed to 7-37, Sidney/James Islands to 1-1) | 3 |
| Schedule 9 map title resolved through the clause that cites it (Chilcotin 5-5/5-6, Mitchell 7-27/7-28, Driftwood and Blanchet 7-27) | 4 |
| Cross-reference or continuation (Sch 7 s.1(2) to 7-2–7-15; 7-43 Zone A/B line) | 2 |
| Regional schedule checked against the synopsis (Sch 5 s.9(5) 4-point bucks: 12 units verified, 5-7 to 5-9 conflicting) | 1 |
| Province-wide, not WMU geography (s.18(c) migratory-bird baiting); moved to non-geographic, which now holds 13 + 1 | 1 |

The 13 non-geographic clauses (trophy definitions and similar) remain non-geographic.

## New map shapes

- **87 seasonal park no-hunting shapes** covering all 72 s.19(1)–(4) and (6) parks. They use official TANTALIS park and conservancy polygons, are clipped to the cited M.U.s and labelled with dates. Name differences are recorded, for example Nunsti versus the registry's Nuntsi, and Indian Arm versus Say Nuth Khaw Yum. The 470 s.19(5) parks are a permission (hunting during open seasons only), not a closure, so they are verified but not drawn.
- **Dutch Creek and Brewer Creek MVP closure (4-26).** This shape is new. A simplify step had produced an invalid ring, which caused a TopologyException. The other 508 shapes are byte-identical.
- **Not added.** The 38 MVPR routes whose GIS map edition differs from the current regulation, or whose map no longer appears in it. Synopsis-only no-shooting/no-hunting areas, because no official GIS exists for them. Metes-and-bounds closures, because they have no official GIS. The Ospika goat closure below 1,200 m, because it would need elevation data.

## Decisions applied (round 2, 2026-12-20)

- **38 MVPR routes.** The current MVP Regulation (B.C. Reg. 18/2024, current to Dec 15, 2026) governs. The routes whose GIS cites a superseded or absent map edition are **flagged and not drawn**. Status: unresolved, with a `FLAGGED:` note naming both editions.
- **8 s.19 parks.** Each park is mapped in every M.U. its official TANTALIS polygon actually covers (at least 1% of the park). The citation mismatch is noted on the shape and in the ledger. Portion-only clauses stay clipped to their cited units: Manning 2-17, Gladstone 8-15 and 4-14, and Tweedsmuir 5-10 and 5-11. The same rule moved eight other parks into an extra unit, Bishop River, Clendinning, Tantalus, Goat Range, Junction Sheep Range, Valhalla, Fiordland and T’sa-latl/Smokehouse; each now has a small piece (at least 1% of the park) in a neighbouring unit. Simson Park is now drawn in 2-16, and Wells Gray in 3-45 and 3-46.
- **Region 5 deer.** The legal text governs: Schedule 5 s.9(5) reads region-wide, so 5-7 to 5-9 are verified but not mapped. A synopsis note records the any-buck season the synopsis lists (p.3).
- **Octopus Islands Marine Park.** Assigned to 1-15, from the regulation's "1-l5" misprint.

## Round 2 map work

**National parks.** All seven are now drawn as year-round no-hunting areas, under SOR/81-401 s.4(1)(a), which states that "no person shall … hunt … any wildlife within … a park". Glacier, Mount Revelstoke, Yoho and Kootenay are on Schedule 1 of the Canada National Parks Act. Pacific Rim, Gulf Islands and Gwaii Haanas are park reserves on Schedule 2, so the notes cite s.40 Indigenous harvesting, plus s.41 for the Haida at Gwaii Haanas. Firearms must be unloaded and cased under s.20. The law text is the Justice Canada consolidated XML: regulations current to 2026-01-19, Act to 2025-07-24. The boundaries are the federal Canada Lands Administrative Boundaries. The NRCan service answered once and then timed out, so the BC WFS copy of the same CLAB layer is used.

**Official georeferenced closed-area maps (15).** The BC synopsis page links GeoBC geoPDFs that carry their own `/VP /Measure` registration. The page-to-ground fit residual ranges from 0.009 m to 0.305 m. Red outlines are polygonized. Where the legend reads "within 400 m of the roads highlighted", the highlighted road lines are buffered by 400 m. These maps cover:

- synopsis maps A18, B13, B33, D14, E10, E11, E18, F9, F38, H10, H24 and J18;
- three 2026 closures that the synopsis describes only in text: Shaman Island (3-67/26), Highway 113 no hunting/shooting (3-69/26) and Highway 113 shot only (9-22u/26).

B13 Squamish is captioned M.U. 2-8, but the official map places it in 2-6; this is noted. Marble Canyon (C14) was already drawn this way. Script: `scripts/extract-closed-area-geopdfs.py`.

**Synopsis-map georeferencing (Camelsfoot method), all 189 in-scope maps.** These are maps whose caption is no hunting, no shooting or weapon restriction. Script: `scripts/georeference-synopsis-maps.py`.

- **Controls.** Map labels inside each frame are matched to official geometry: BC Geographical Names points, Freshwater Atlas lakes and named streams, and Digital Road Atlas roads and highways.
- **Fit.** A two-point consensus is followed by a least-squares north-up or similarity fit, refined by nearest-point iteration.
- **Checkpoint error.** The largest leave-one-out error over the agreeing controls.
- **Fills.** Grey fills and hatch patterns are recovered by recolouring each PDF pattern.
- **Acceptance.** At least 3 controls, a checkpoint error of 1,500 m or less (precedent: Camelsfoot C21 at 1,245 m), and at least 50% overlap with the cited WMUs.

| Outcome | Maps |
|---|---|
| Mapped from an official geoPDF | 12 |
| Mapped from the synopsis estimate (A4 508 m, A7 808 m, B5 566 m, J10 74 m, J16 417 m) | 5 |
| Already mapped by an earlier official layer (parks, WMAs, MVPR) | 7 |
| Fewer than 3 named-feature controls in the inset | 150 |
| Checkpoint error over 1,500 m (B25, A19, E24, A13, A22, B7, F27, A20, A1, F14, F16; 1.7–14 km) | 11 |
| No map frame found / no restriction fill identified | 4 |

**Accuracy warning.** F38 (K'waal–Kitkiata) was georeferenced both ways. Against the official geoPDF, the synopsis estimate differs by up to **3.1 km** (IoU 0.63), while its checkpoint error was 1.2 km. Checkpoint error therefore understates true boundary error, here by about 2.5×. Estimated shapes are labelled "· estimated", and both their checkpoint error and this validation result appear in the ledger notes. Most synopsis insets are schematic and carry 2–10 labels, many of them unnamed roads. **They cannot be registered reliably without an official boundary file**, so they stay verified but not mapped, with the reason recorded.

**WMU 2-1 re-check.**

- 98.9% of 2-1 is E.C. Manning Park (TANTALIS 645).
- No Region 2 synopsis map label matches a named place inside 2-1.
- No MVPR record or Hunting Regulation clause cites 2-1.
- The s.19(1) Manning closure (Jun 16 – Sep 9) is limited to "that portion in M.U. 2-17 only".
- Park Act rules weren't checked, because bclaws was unavailable. The ledger records 2-1 as **unresolved**.

## Updated summary (round 2)

Each cell shows the count, with the change since round 1 in brackets.

| Region | Verified & mapped | Verified, not mapped | Conflicting | Unresolved | Total |
|---|---|---|---|---|---|
| 1 | 26 (+8) | 208 (-5) | 0 (+0) | 0 (-2) | 234 |
| 2 | 40 (+10) | 99 (-2) | 7 (-3) | 1 (+1) | 147 |
| 3 | 103 (+2) | 353 (+0) | 7 (-2) | 25 (+0) | 488 |
| 4 | 281 (+19) | 632 (-1) | 1 (-25) | 35 (+12) | 949 |
| 5 | 113 (+11) | 197 (-3) | 3 (-15) | 20 (+11) | 333 |
| 6 | 40 (+8) | 522 (-2) | 3 (+0) | 0 (-1) | 565 |
| 7A | 106 (+0) | 505 (+0) | 6 (-3) | 10 (+3) | 627 |
| 7B | 84 (+4) | 413 (-4) | 15 (-1) | 1 (+1) | 513 |
| 8 | 66 (+8) | 311 (-6) | 1 (-1) | 3 (+0) | 381 |
| **All** | **859** (+70) | **3240** (-23) | **43** (-50) | **95** (+25) | **4237** |

| Category | VM | VN | CF | UR |
|---|---|---|---|---|
| No hunting | 46 | 99 | 0 | 0 |
| No shooting | 6 | 91 | 0 | 0 |
| Species-specific | 2 | 1498 | 3 | 0 |
| Weapon restriction | 1 | 963 | 0 | 0 |
| Vehicle closure · year-round | 334 | 2 | 17 | 36 |
| Vehicle closure · seasonal | 162 | 0 | 16 | 9 |
| Access route | 204 | 9 | 7 | 49 |
| Protected area | 104 | 578 | 0 | 1 |

## Round 3 (2026-12-20, local): everything that could be done without the user or government

### What was added
- **Park weapon-discharge closures, 622 shapes.** Under B.C. Reg. 180/90 s.29, a firearm, bow or crossbow may be discharged in a provincial park only during an open season, and only in parks listed in Schedule B. Every TANTALIS park, protected area and ecological reserve was classified:
  - 563 are listed in Schedule B.
  - 377 are not listed and are mapped as closed.
  - 148 are ecological reserves (B.C. Reg. 196/2023), mapped as closed.
  - 11 allow hunting in only part of the park and are not drawn, except E.C. Manning. Manning is drawn without the 2-17 portion (the Snass Creek addition), and the boundary is inferred.
  - Check: none of the 465 parks in Hunting Regulation s.19(5) is missing from Schedule B.
  - Not drawn: the 400 m no-hunting buffer along park roads (s.29(2)).
- **Closed Areas Regulation (76/84).** All 250 current sections have a status and a WMU; 37 have at least one mapped WMU.
  - 27 sections are rebuilt from official GIS (FWA lakes and islands, DRA highways, FTEN roads, ABMS municipalities, CLAB reserves, TANTALIS parks). Among them:
    - Schedule 9 s.22: shot-only within 0.4 km of Highways 16, 37, 97, 29, 35, 6, 5, 27, 39, 37A and 118, between the end points the section names.
    - Schedule 5 s.28(7)(b): Highway 99 from West Vancouver to Squamish, 0.4 km west and 1.0 km east of the centreline.
  - 4 sections are mapped from the GeoBC map attached to that section: 5.1-13, 5.1-14, 7-45 and 7-53. GeoBC numbers Schedule 5.1 maps without the "5.", so its "1-14/22" is the attached map "Closed Area 5.1-14/22".
  - 7 sections are mapped through their synopsis map's own shape.
  - The rest are VN. They are metes-and-bounds or lot-based descriptions, or end at points that are not in GIS. WMUs come from the cited M.U., the synopsis caption, or the official BC Geographical Names or TANTALIS position of the named place.
  - 5-28(7)(d), Highway 113, was repealed by B.C. Reg. 97/2026 and replaced by Sch 3 s.69 (map 3-69/26) and the Sch 9 s.22 map 9-22u/26, which are drawn.
- **Ospika River mountain goat closure below 1 200 m.** Drawn as the Freshwater Atlas watershed (2 980 km²) intersected with NRCan MRDEM-30 below 1 200 m, read at 60 m: 691 km². It matches the shaded valleys on synopsis Map G21. The drawn edge is within about 100–200 m of the true contour.
- **Synopsis maps.**
  - Synopsis maps are now linked by name to the official park and Closed Areas shapes in the same WMU.
  - Georeferencing now also uses TANTALIS parks, municipalities and FWA islands as controls.
  - The checkpoint error is now measured only at point-like controls (named places, and the centres of small lakes, islands or parks), and at least 3 are required. In round 2 a label inside a large polygon scored 0 m. Under this stricter test A4, A13, B5 and B25 pass, and A7, J10 and J16 no longer do.
  - In-scope synopsis maps with a VM assignment: 44 (round 2: 24).
- **MVP Regulation (current to Dec 15, 2026) applied as the governing text, following the 2026-12-20 decision.**
  - 11 GIS records belong to sections repealed by B.C. Reg. 97/2026: Sch 1 s.21 and s.40, Sch 2 s.35, s.41 and s.43. They are listed in `repealedInGis` and no longer counted.
  - 30 WMU assignments existed only because a GIS polygon or route spills into a WMU the section does not name. Each section reads "in any portion of M.U. X". These are listed in `notInForceInWmu`. The largest are Muskwa-Kechika in 7-53 (446 km²) and Aylard Creek in 7-31 and 7-35 (55 and 41 km²); BC Wildlife should be told about them.
  - The part of a removed polygon that lies in a WMU the section does name is kept, for example Hart Ranges Three Brothers: 24.8 km² in 7-18.
  - 50 WMU assignments (39 GIS records) whose GIS map is a newer edition than the one the regulation cites are VN with a FLAGGED note when the legal text confirms the WMU and period. Examples: 5-3/26 against 5-3/23, 1-68/24 against 1-68/23.
  - The regulation reads "M.U. 328" for Skull Mountain. This is read as 3-28 and flagged.

- **2026-12-21 synopsis caption categories corrected.**
  - "Motor Vehicle Closed Area" and "ATV for Hunting Closed Area" captions had been read as hunting closures because they contain "Closed Area". They are vehicle closures. 35 entries were changed, including C3, C13, C16, C20, H26 and J21.
  - Each one is now linked by name to its MVPR record where one exists. Every link was checked by name, and 25 entries became VM this way.
  - J21 had been linked to Mabel Lake Park, which is a different restriction. It is now linked to MVP 1-111/23, Joss, Tsuius and Mable Mountains.
  - "No Shooting, Hunting or Trapping" captions now get both No hunting and No shooting (D1, D2, D10, D23, D26, E5, F19, G2, J15, A27).
  - A note-sharing bug that put one WMU's "Mapped through" note on another WMU's entry (J14 in 8-14) is fixed.
- **2026-12-21 Closed Areas Regulation re-read from live bclaws** (current to Dec 15, 2026; 253 sections). B.C. Reg. 97/2026 changes are applied:
  - New Sch 3 s.67 Shaman Island (6-25), s.68 Burnt River (7-22) and s.69 Nisg̱a'a Highway. s.69 names no M.U.; it is placed in 6-14 and 6-15 from its attached official map 3-69/26.
  - Sch 5 s.28(7)(d), Highway 113, is repealed.
  - Sch 9 s.22 now covers West Fraser Road. The lettered map 9-22t/26 (Map E18) is linked in 5-2, 5-13 and 5-14.
- **2026-12-21 flagged MVPR routes checked against the current official maps.** GeoBC publishes every current MVP Regulation map as a georegistered vector PDF on the gov.bc.ca motor-vehicle-prohibitions pages. `scripts/check-flagged-mvp-routes.py` does the following for each of the 38 flagged routes:
  - confirms the edition printed on the map;
  - registers the map to BC Albers;
  - measures the GIS line against the map's highlighted roads.
  - **28 confirmed and now shown:** 100 % of each line lies within 50 m (p95 under 4 m) and the colour matches its status. They are listed in `mvpr-edition-check.json`, and each route's description records the check.
  - **10 stay flagged:**
    - R2 and R3: lines not on map 1-83/24.
    - R5: the map shows it seasonal.
    - R76: 2 % on map.
    - R63 ×3: the published PDF is 2-54/26, but the regulation lists 2-54/23.
    - R188: no route stroke read on the snowmobile map 5-6/26.
  - Galton Range route 98 in 4-22 is now in "not in force" because s.32 names only 4-2.
- **2026-12-21 park and ecological reserve rules re-checked live.** B.C. Reg. 180/90 was last amended Oct 1, 2026 by B.C. Reg. 68/2026, which repealed only s.56(c). s.29 and Schedule B are unchanged. B.C. Reg. 196/2023 is not amended. Evidence now cites the live consolidations.

### Summary by region (restriction × WMU assignments)

| Region | VM | VN | CF | UR | total | VM round 2 | CF+UR round 2 |
|---|---|---|---|---|---|---|---|
| 1 | 203 | 255 | 0 | 0 | 458 | 26 | 0 |
| 2 | 156 | 186 | 0 | 0 | 342 | 40 | 8 |
| 3 | 184 | 388 | 0 | 0 | 572 | 103 | 32 |
| 4 | 367 | 676 | 0 | 2 | 1 045 | 281 | 36 |
| 5 | 181 | 203 | 0 | 5 | 389 | 113 | 23 |
| 6 | 138 | 549 | 0 | 0 | 687 | 40 | 3 |
| 7A | 161 | 528 | 0 | 4 | 693 | 106 | 16 |
| 7B | 149 | 424 | 3 | 1 | 577 | 84 | 16 |
| 8 | 127 | 332 | 0 | 0 | 459 | 66 | 4 |
| **All** | **1 666** | **3 541** | **3** | **12** | **5 222** | 859 | 138 |

### Summary by category

| Category | VM | VN | CF | UR | total | VM round 2 | CF+UR round 2 |
|---|---|---|---|---|---|---|---|
| Species-specific | 9 | 1 491 | 3 | 0 | 1 503 | 2 | 3 |
| Weapon restriction | 62 | 993 | 0 | 0 | 1 055 | 1 | 0 |
| No hunting | 696 | 200 | 0 | 0 | 896 | 46 | 0 |
| Protected area | 104 | 599 | 0 | 0 | 703 | 104 | 1 |
| Vehicle closure · year-round | 358 | 39 | 0 | 0 | 397 | 334 | 53 |
| Access route | 234 | 10 | 0 | 11 | 255 | 204 | 56 |
| No shooting | 34 | 193 | 0 | 0 | 227 | 6 | 0 |
| Vehicle closure · seasonal | 169 | 16 | 0 | 1 | 186 | 162 | 25 |

## What remains (needs BC Wildlife or GeoBC)

- **10 flagged MVPR routes (UR).** Their GIS lines do not match the current official map (see 2026-12-21 above). They need BC Wildlife to publish updated GIS lines, or hand-tracing from the official PDFs.
- **2 GIS-only WMUs (UR).** Trident Glacier is mapped in 4-37, which Sch 5 s.3(2) does not name; Morkill Forest Road is mapped in 7-5, which Sch 2 s.54 does not name. Both need BC Wildlife to confirm.
- **3 conflicts: H21, H22 and H23 (Region 7B).** The synopsis diagrams and the Schedule 7 coordinates disagree. These need BC Wildlife or the 2010 scheduled map.
- **213 Closed Areas sections and 152 synopsis maps that are VN only.** Metes-and-bounds, lot-based and inset maps cannot be drawn from public GIS within the stated error. They need GeoBC's boundary files (a data request) or careful hand digitizing.
- **Not drawn by design.** Hunting Regulation s.29(2), no hunting within 400 m of park roads. Province-wide 100 m buffers around dwellings, schools and similar (Closed Areas Sch 3 s.19(a)–(c)).

## Rebuild (local)

```
python3 scripts/check-flagged-mvp-routes.py     # older-edition routes vs current official GeoBC maps (needs pymupdf, pypdf)
python3 scripts/prepare-gos-routes.py         # MVPR routes (+ edition-checked routes)
python3 scripts/expand-gos-province.py        # MVPR areas
python3 scripts/build-park-closures.py        # s.19 seasonal park shapes (mapped where each park lies)
python3 scripts/national-park-context.py      # federal national-park no-hunting areas
python3 scripts/extract-closed-area-geopdfs.py   # official closed-area geoPDFs (needs pymupdf, pypdf)
python3 scripts/georeference-synopsis-maps.py    # synopsis-map estimates (needs pymupdf, scipy)
python3 scripts/build-park-weapon-closures.py    # B.C. Reg. 180/90 s.29 + ecological reserves (Schedule B)
python3 scripts/parse-closed-areas-regulation.py # all 253 current Closed Areas Regulation sections (live bclaws)
python3 scripts/rebuild-closed-areas.py          # sections rebuilt from official GIS
python3 scripts/build-ospika-elevation.py        # Ospika goat closure below 1 200 m (needs rasterio)
python3 scripts/reconcile-province-restrictions.py   # ledger + resolutions (needs pymupdf)
HS_REFRESH_ONLY=bc-gos-research.js,bc-gos-research.css node scripts/refresh-local-gos.cjs   # writes only this work's assets
node scripts/test-province-restriction-inventory.cjs
```
