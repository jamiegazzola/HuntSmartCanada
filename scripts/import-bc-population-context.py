"""Transcribe the reviewed 2022 provincial table; preserve published ranges.

Source: Large Ungulate Abundance in British Columbia, 2022, page 1.
Columns are independent publisher estimates, not additive WMU counts.
"""
import json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
SOURCE='https://www2.gov.bc.ca/assets/gov/environment/plants-animals-and-ecosystems/wildlife-wildlife-habitat/ungulates/2022_provincial_ungulate_population_estimates.pdf'
REGIONS=['1','2','3','4','5','6','7A','7B','8','all']
# 2022 estimate range (or the literal published zero) and trend vs 2017.
DATA={
'Moose': [(10,20,'stable'),(70,100,'stable'),(7000,9000,'stable'),(4000,6000,'stable'),(15000,24000,'stable'),(25500,48000,'declining to stable'),(23500,39000,'stable'),(37500,60500,'declining to stable'),(4000,5000,'stable to increasing'),(115000,192000,None)],
'Elk': [(5300,6300,'stable to increasing'),(2200,2800,'increasing'),(300,500,'increasing'),(10000,20000,'declining to stable'),(350,500,'stable to increasing'),(300,700,'stable to increasing'),(1000,1800,'increasing'),(15000,35000,'stable to increasing'),(2500,3500,'stable to increasing'),(35000,71500,None)],
'Black-tailed Deer': [(44000,65000,'stable'),(17000,29000,'stable'),(1000,2000,'stable'),(0,0,None),(1000,6000,'stable'),(35000,55000,'stable'),(0,0,None),(0,0,None),(0,0,None),(98000,155000,None)],
'Mule Deer': [(0,0,None),(3000,5000,'stable'),(30000,50000,'stable'),(10000,20000,'stable'),(15000,25000,'stable'),(2000,3000,'stable'),(3000,6000,'stable'),(4000,7000,'stable'),(28000,42000,'stable'),(95000,160000,None)],
'White-tailed Deer': [(0,0,None),(20,50,'stable'),(6000,10000,'stable to increasing'),(30000,60000,'declining to stable'),(2000,5000,'increasing'),(500,1500,'stable'),(500,1000,'stable'),(4000,10000,'stable'),(31000,44000,'stable'),(74000,135000,None)],
'Bison': [(0,0,None),(0,0,None),(0,0,None),(0,0,None),(0,0,None),(0,0,None),(0,0,None),(1100,1900,'three distinct populations; mixed trends'),(0,0,None),(800,1800,None)],
'Thinhorn Sheep': [(0,0,None),(0,0,None),(0,0,None),(0,0,None),(0,0,None),(4100,7700,'declining to stable'),(300,600,'stable'),(6700,9900,'declining to stable'),(0,0,None),(11000,18500,None)],
'Bighorn Sheep': [(0,0,None),(0,0,None),(1400,1600,'declining to stable'),(1700,2000,None),(350,500,'declining'),(0,0,None),(0,0,None),(100,200,'declining'),(600,900,'declining'),(4000,5500,None)],
'Mountain Goat': [(1500,2600,'stable'),(1700,3000,'increasing'),(1600,1800,'stable'),(7000,8000,'stable to increasing'),(3500,5000,'stable'),(19000,25000,'declining to stable'),(4500,8500,'stable'),(4400,6700,'declining to stable'),(200,300,'stable'),(43000,61000,None)]
}
METHODS={
'Moose':'Aerial surveys of management units; regional figures extrapolated from unit estimates.',
'Elk':'Aerial surveys of management units; regional figures extrapolated from unit estimates.',
'Black-tailed Deer':'Estimate primarily based on harvest figures.',
'Mule Deer':'Estimate primarily based on harvest figures.',
'White-tailed Deer':'Estimate primarily based on harvest figures.',
'Bison':'Aerial surveys; includes plains and wood bison.',
'Thinhorn Sheep':'Population monitoring; herd-level trends may differ.',
'Bighorn Sheep':'Population monitoring; herd-level trends may differ.',
'Mountain Goat':'Population monitoring; herd-level trends may differ.'
}
out={'schema':1,'source':SOURCE,'year':2022,'trendBaseline':2017,'method':METHODS,'series':{sp:dict(zip(REGIONS,series)) for sp,series in DATA.items()}}
assert len(DATA)==9 and all(len(v)==10 for v in DATA.values())
p=ROOT/'source-data/bc-harvest/population-2022.json';p.write_text(json.dumps(out,separators=(',',':'))+'\n')
print('Population: 90 published regional/provincial estimates')
