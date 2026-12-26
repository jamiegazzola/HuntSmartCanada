#!/usr/bin/env python3
"""Alberta general seasons panel data for the local preview (window.HS_AB_GOS).

Inputs:
  source-data/alberta-harvest/ab-seasons-2026.json          (scripts/parse-alberta-seasons.py)
  source-data/alberta-harvest/resident-archive-2010-2025.json.gz (Alberta hunter harvest reports)
  ab-wmu-geojson-*.js                                        (the app's Alberta WMU list)
  source-data/alberta-harvest/ab-birds-2026.json            (scripts/parse-alberta-birds.py)
  source-data/alberta-harvest/ab-lawcheck.json              (scripts/build-ab-lawcheck.py)
Output: source-data/alberta-harvest/ab-gos-panel.json
"""
import json,gzip,re
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]

def wmu_list():
  ids=set()
  for n in (1,2,3):
    t=(ROOT/f'ab-wmu-geojson-{n}.js').read_text()
    ids|=set(re.findall(r'"WMUNIT_NUM":"(\d+)"',t))
  return sorted(ids,key=int)

HARVEST={'Elk':'elk','White-tailed Deer':'white-tailed-deer','Mule Deer':'mule-deer','Moose':'moose','Black Bear':'black-bear','Bighorn Sheep':'bighorn-sheep'}
ORDER=['White-tailed Deer','Mule Deer','Moose','Elk','Black Bear','Cougar','Bighorn Sheep','Pronghorn']
G=lambda p:'https://albertaregulations.ca/2026-Alberta-Hunting-Regulations.pdf#page='+str(p)
# Restricted areas the guide describes in words only (pp.36-39). Shown as notes on the unit; not drawn.
AREA_NOTES=[
  (['524','536','537','539'],'Northwest Bison Protection Area (all or part of the WMU): no bison hunting except the special seasons in WMUs 536 and 539.',39,'all'),
  (['540'],'Wabasca Bison Protection Area (part of the WMU): no bison hunting.',39,'all'),
  (['416','418'],'Upper Red Deer River Special Bison Area (part of the WMU).',39,'all'),
  (['102'],'Pakowki Lake game bird sanctuary: no game bird hunting and no shotguns without a special permit.',39,'birds'),
  (['148'],'Many Island Lake game bird sanctuary: no game bird hunting and no shotguns without a special permit.',39,'birds'),
  (['212'],'Inglewood game bird sanctuary (also a federal migratory bird sanctuary).',39,'birds'),
  (['220'],'Red Deer game bird sanctuary (also a federal migratory bird sanctuary).',39,'birds'),
  (['238'],'Birch Lake game bird sanctuary.',39,'birds'),
  (['242'],'Miquelon Lake and Ministik Lake game bird sanctuaries.',39,'birds'),
  (['357'],'Saskatoon Lake game bird sanctuary (also a federal migratory bird sanctuary).',39,'birds'),
  (['503'],'Lac La Biche game bird sanctuary.',39,'birds'),
  (['530'],'Richardson Lake game bird sanctuary (also a federal migratory bird sanctuary).',39,'birds'),
  (['523'],'Kimiwan Lake game bird sanctuary.',39,'birds'),
  (['438'],'No big game hunting on the Gregg River Resources and Cardinal River Coal mineral surface leases.',39,'big'),
  (['357'],'Saskatoon Mountain Primitive Weapons Area: only shotguns, muzzleloaders and archery for big game.',39,'big'),
  (['726'],'Cold Lake Air Weapons Range: no hunting.',39,'all'),
  (['728','730'],'CFB Wainwright: no hunting except the special licence seasons; 7:00 am safety briefing on your first day; non-toxic shot for birds.',63,'all'),
  (['732'],'CFB Suffield: no hunting except the special seasons.',39,'all'),
  (['734','736','738'],'Wilderness area (Ghost River, Siffleur, White Goat): no hunting.',39,'all'),
  (['936'],'Cooking Lake-Blackfoot: online orientation and a firearms discharge permit are required.',63,'all'),
]
SHEEP_NOTE='Class 1 and class 2 sheep cannot be hunted within: 0.8 km of Highway 1A (Stoney reserve to Canmore) and of Highway 3; 1.6 km of the Sheep River from the WMU 406 boundary up to Dyson Creek; 1.6 km of the Inland Cement quarry near Cadomin; 1.6 km of Whitehorse Creek and the Forestry Trunk Road south of Cadomin; 1.6 km of where Highway 16 meets the Jasper park boundary; 3.2 km of the Forestry Trunk Road and South Ram River crossing (guide p.39).'
BIRDS=['Snow & Ross\'s Geese','Canada & White-fronted Geese','Ducks, Coots, Snipe & Cormorants','Sandhill Crane','Pheasant (male)','Ruffed Grouse','Spruce Grouse','Sharp-tailed Grouse','Ptarmigan','Blue (Dusky) Grouse','Gray Partridge','Wild Turkey']

def main():
  src=json.loads((ROOT/'source-data/alberta-harvest/ab-seasons-2026.json').read_text())
  wmus=wmu_list();known=set(wmus)
  rows=[];missing=set()
  for i,r in enumerate(src['rows']):
    us=[u for u in r['units'] if u in known]
    missing|={u for u in r['units'] if u not in known}
    if not us:continue
    seasons=[]
    for kind in ('archery','general'):
      for s in r[kind]:
        seasons.append(dict(kind=kind,draw=s['draw'],dates=[a+' – '+b for a,b in s['dates']],note=s['note']))
    notes=list(r['notes'])
    if r['species']=='Bighorn Sheep':notes.append(SHEEP_NOTE)
    rows.append(dict(id=i,species=r['species'],cls=r['type'],zone=r['zone'],units=us,unitsText=r['unitsText'],seasons=seasons,
      notes=notes,unitNotes=r['unitNotes'],page=r['page']))
  birds=json.loads((ROOT/'source-data/alberta-harvest/ab-birds-2026.json').read_text())
  for j,r in enumerate(birds['rows']):
    us=[u for u in r['units'] if u in known]
    if not us:continue
    rows.append(dict(id=1000+j,species=r['species'],cls='Daily limit '+r['daily']+' · possession '+r['possession'],zone='',bird=True,units=us,unitsText=r['unitsText'],
      seasons=[dict(kind='general',draw=r['draw'],dates=[a+' – '+b for a,b in se['dates']],note='') for se in r['seasons']],
      notes=[n for n in birds['notes'] if ('turkey' in n.lower())==(r['species']=='Wild Turkey') and 'WMU' not in n],unitNotes={},page=63))
  chk=json.loads((ROOT/'source-data/alberta-harvest/ab-lawcheck.json').read_text())
  arc=json.loads(gzip.open(ROOT/'source-data/alberta-harvest/resident-archive-2010-2025.json.gz').read())
  harvest={}
  for sp,key in HARVEST.items():
    for g,vals in arc['groups'].items():
      k,u=g.split('|')
      if k!=key:continue
      pts=[[y,h,s] for y,h,s,_,_ in vals]
      if pts:harvest[sp+'|'+u]=pts
  out=dict(edition='2026',source=src['source'],sha256=src['sha256'],harvestSource=arc['source'],
    species=[s for s in ORDER if any(r['species']==s for r in rows)],birds=[b for b in BIRDS if any(r['species']==b for r in rows)],wmus=wmus,rows=rows,harvest=harvest,notInMap=sorted(missing),
    areaNotes=[dict(units=u,text=t,url=G(pg),scope=sc) for u,t,pg,sc in AREA_NOTES],
    lawcheck=dict(guide=chk['guide'],law=chk['law'],lawCurrentTo=chk['lawCurrentTo'],lawInstrument=chk['lawInstrument'],stats=chk['stats'],
      cards=[{k:c[k] for k in ('species','unit','cls','kind','guide','law','why','guidePage','lawPage','openGeneral')} for c in chk['cards']]))
  (ROOT/'source-data/alberta-harvest/ab-gos-panel.json').write_text(json.dumps(out,ensure_ascii=False,separators=(',',':'))+'\n')
  open_units={s:len({u for r in rows if r['species']==s and any(not x['draw'] for x in r['seasons']) for u in r['units']}) for s in out['species']}
  print(len(rows),'rows;',len(wmus),'WMUs in the map; units with a non-draw season:',open_units,'; units not in the map:',out['notInMap'])

if __name__=='__main__':main()
