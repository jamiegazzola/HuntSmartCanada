# Trophy Data

The free (signed-in) section summarizes recorded hunter harvests, including inspections without biological measurements. It uses calendar harvest years. Annual registrations, measured ages and dimensions each have their own denominators. Percentiles use linear interpolation at (n − 1)p. The 10th and 90th percentiles require 50 measurements, and the 95th requires 100. Age histograms count measured animals. Registration histories preserve gaps. Harvest month is calculated from valid dates only.

## British Columbia

The [provincial inspection catalogue](https://catalogue.data.gov.bc.ca/dataset/compulsory-inspection-data-1900-to-2023-24) provides the Old CI and WILD worksheets and field definitions under the Open Government Licence – British Columbia. The edition contains 128,102 hunter-harvest inspections with known species and harvest year, across both systems and all residencies. Identical IDs within each system are deduplicated; conflicting duplicates are excluded. Inspection requirements vary by time and region. The minimum year in this extract is 1900, and some calendar dates extend into 2025. The age series prioritizes consistent tooth ages, then the recorded wear/stain or other numeric age. Categorical age codes are excluded.

Subtype series overlap their parent species. Historical elk and sheep records with unspecified type remain available under Elk and Mountain Sheep. Skull dimensions use the historical carnivore columns documented in mm. The WILD field definitions do not identify a unit for tip spread or skull dimensions. Moose tip spread uses the inferred-millimetre convention (250–2,000 mm numeric QA range; other values excluded, no automatic rescaling). UI displays inches with an assumption note. Historic maximum-spread literature does not prove the modern tip-spread definition. Paired sums require both observations. Side-specific antler point and brow tine counts are available for WILD ungulates with data. This edition does not provide BC horn lengths or base circumferences.

## Alberta

The [Class 1 registration workbook](https://www.alberta.ca/bighorn-sheep-management) contains 10,086 legal bighorn harvest registrations in 1971–2025. The totals cover all residencies. Records with a missing or historical WMU contribute to the provincial total only. Found-dead and other causes of death are excluded. Horn units are centimetres, consistent with the [published methods for the provincial registration series](https://doi.org/10.1111/1365-2664.13562). Summary measurements are checked against their component fields. In 2025 the side columns changed order relative to their headers. Only independently consistent longest horn and mean base circumference values are retained for that year. The age series has 9,931 measurements. Horn length and base circumference have 9,770 and 9,741 verified summaries respectively.

## Geography and delivery

WMU totals use an exact current polygon identifier. BC zone totals additionally require a matching source-reported zone, species map category and WMU. The current polygon illustrates the location; historical boundary equivalence is unknown. Alberta draw-choice polygons provide context for WMU-level statistics. Survey estimates and draw-choice totals are separate existing datasets and are never added to inspection counts.

The build checks SHA-256 before reading either official workbook. A changed upstream edition requires review before its hash is updated. Generated aggregates are bundled into the Netlify function, outside the public site. The handler verifies the Firebase token. The production function explicitly disables the paid entitlement requirement during the free rollout; the original entitlement implementation and default paid-mode tests are retained. The client requests data only when expanded; logout clears displayed results. No complimentary credit is charged.

Run `python3 -m pip install -r requirements.txt`, `python3 scripts/build-trophy-data.py`, then `node scripts/test-trophy-data.mjs`. Optional `--bc` and `--ab` paths accept checksum-matching offline copies.

## Additional measurements and references

Physical dimensions display in inches (mm / 25.4 or cm / 2.54). Largest recorded, paired horn asymmetry, total antler points, paired skull sums and top 50/25/10/5/1% thresholds use measured samples; thresholds require respectively 1/20/50/100/500 observations. Continuous distributions use fixed-width bins; age/count distributions use exact values. Stone sheep regional reference means from Douhard et al. (2015), Dryad doi:10.5061/dryad.df81n, Figure 4 (SHA-256 6771b37d9d5a00f7233673496c2fab4da7fc56ffddf238ade988c01e7814318d), are regional study means from Skeena and Peace, not WMU-specific observations. They do not support individual horn percentiles. Original hunt cards retain their maps; research is appended in full-width panels.
