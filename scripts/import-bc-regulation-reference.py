"""Extract verbatim season-table cells from the reviewed consolidated BC statute.

This is a reference index, not a legal opportunity classifier. Footnotes,
method restrictions, closures, federal rules and mapped portions remain in
the official source. Do not use this extract to paint current legal areas.
"""
import hashlib, json, re, sys
from html.parser import HTMLParser
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
URL='https://www.bclaws.gov.bc.ca/civix/document/id/lc/statreg/190_84_00_multi'
class ScheduleParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tables=[];self.depth=0;self.row=None;self.cell=None;self.anchor=None
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=='a' and a.get('name'):self.anchor=a['name']
        if tag=='table':
            self.depth+=1
            if self.depth==1:self.tables.append((self.anchor,[]))
        if self.depth==1 and tag=='tr':self.row=[]
        if self.depth==1 and tag in ('th','td'):self.cell=[]
        if self.cell is not None and tag in ('br','p','div'):self.cell.append(' ')
    def handle_endtag(self,tag):
        if tag=='table':self.depth-=1
        if self.depth==1 and tag in ('th','td') and self.cell is not None:
            self.row.append(' '.join(''.join(self.cell).split()));self.cell=None
        if self.depth==1 and tag=='tr' and self.row is not None:
            self.tables[-1][1].append(self.row);self.row=None
    def handle_data(self,data):
        if self.cell is not None:self.cell.append(data)
def main(path):
    raw=path.read_bytes();html=raw.decode('utf-8')
    date=re.search(r'This consolidation is current to ([^<]+)\.',html)
    assert date and date[1]=='November 17, 2026','Review new legal consolidation before replacing reference'
    p=ScheduleParser();p.feed(html)
    rows=[]
    for region in range(1,9):
        candidates=[rs for anchor,rs in p.tables if anchor=='Schedule'+str(region)]
        assert len(candidates)==1,(region,len(candidates))
        table=candidates[0];assert table[0]==['Item','Species','Management Units','Open Season','Bag Limit']
        items=set()
        for row in table[1:]:
            if len(row)==2 and row[1].startswith('Repealed.'):continue
            assert len(row)==5 and all(row), (region,row)
            item,animal,units,season,bag=row
            assert item not in items,(region,item)
            items.add(item)
            rows.append({'region':region,'item':item,'animal':animal,'units':units,'season':season,'bag':bag})
    assert len(rows)>=300
    out={'schema':1,'source':URL,'consolidation':'2026-11-17','sha256':hashlib.sha256(raw).hexdigest(),'rows':rows}
    dest=ROOT/'source-data/bc-harvest/current-regulation-reference.json'
    dest.write_text(json.dumps(out,ensure_ascii=False,separators=(',',':'))+'\n')
    print('Official provincial season-table reference:',len(rows),'rows, 8 schedules, source hash',out['sha256'])
if __name__=='__main__':main(Path(sys.argv[1]))
