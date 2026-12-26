'use strict';
// Install original BC government historical elk GIS polygons for Vancouver Island.
// Keep the legacy build step and mainland replacement footprint stable.
const fs=require('node:fs'); const path=require('node:path');
const source=JSON.parse(fs.readFileSync(path.join(__dirname,'assets','roosevelt-island-2005.geojson'),'utf8'));
if(source.type!=='FeatureCollection' || !Array.isArray(source.features) || source.features.length!==24 || source.compilation_year!==2005 || source.source_archive_sha256!=='6ca7deff332624ee9355d75d18337784fd738b26a16898e3670db1b72ad722d9' || !source.coverageBoundary || new Set(source.features.map(f=>f.properties.density_class)).size!==3) throw Error('Island dataset validation failed');

function validateIslandGeometry(dataset) {
  const counts = { H:0, M:0, L:0 };
  let vertexCount = 0;
  for (const feature of dataset.features) {
    const klass = feature?.properties?.density_class;
    if (!Object.hasOwn(counts, klass)) throw Error('Unexpected Island historical density class: ' + klass);
    counts[klass]++;
    const geometry = feature.geometry;
    if (!geometry || !['Polygon', 'MultiPolygon'].includes(geometry.type)) throw Error('Invalid Island polygon geometry');
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    if (!Array.isArray(polygons) || !polygons.length) throw Error('Empty Island geometry');
    for (const rings of polygons) {
      if (!Array.isArray(rings) || !rings.length) throw Error('Island polygon has no rings');
      for (const ring of rings) {
        if (!Array.isArray(ring) || ring.length < 4) throw Error('Island polygon has an incomplete ring');
        const first = ring[0], last = ring[ring.length-1];
        if (!Array.isArray(first) || !Array.isArray(last) || Math.abs(first[0]-last[0])>1e-6 || Math.abs(first[1]-last[1])>1e-6) throw Error('Island polygon ring is not closed');
        let doubleArea = 0;
        for (let i=0; i<ring.length; i++) {
          const p=ring[i], q=ring[(i+1)%ring.length];
          if (!Array.isArray(p) || p.length<2 || !Number.isFinite(p[0]) || !Number.isFinite(p[1]) || p[0]<-130 || p[0]>-122 || p[1]<47.5 || p[1]>51.5) throw Error('Island polygon coordinate outside Vancouver Island envelope');
          doubleArea += p[0]*q[1]-q[0]*p[1];
          vertexCount++;
        }
        if (Math.abs(doubleArea)<1e-10) throw Error('Degenerate Island polygon ring');
      }
    }
  }
  if (Object.values(counts).some(n=>!n)) throw Error('Island high/moderate/low density classes are incomplete');
  if (!['Polygon','MultiPolygon'].includes(dataset.coverageBoundary.type)) throw Error('Missing georeferenced Island coverage boundary');
  console.log('Audited '+dataset.features.length+' Island polygons, '+vertexCount+' vertices and H/M/L density classes');
}
validateIslandGeometry(source);
if(process.env.CONTEXT!=='production'){console.log('Vancouver Island data validated; production-only layer omitted from preview');process.exit(0)}
const viewerPath=path.join('site','species-map','app.js');
const assetPath=path.join('site','species-map','data','roosevelt-island-2005.geojson');
let viewer=fs.readFileSync(viewerPath,'utf8');
const loadOld="        const [historical, recent] = await Promise.all([\n          historicRoosevelt(renderAbort.signal),\n          recentRoosevelt(renderAbort.signal),\n        ]);";
const loadNew="        const [historical, island, recent] = await Promise.all([\n          historicRoosevelt(renderAbort.signal),\n          staticRange({ asset:'data/roosevelt-island-2005.geojson' }, renderAbort.signal),\n          recentRoosevelt(renderAbort.signal),\n        ]);";
if(!viewer.includes(loadOld))throw Error('Island patch loading anchor not found');
viewer=viewer.replace(loadOld,loadNew);
const historicalOld="        activeData.addGeoJson(historical);";
const historicalNew="        // Preserve the original mainland features and replace only those whose\n        // majority of vertices and centre fall within the Island map footprint.\n        const pointInRing = (point, ring) => {\n          const [x,y]=point;\n          let inside=false;\n          for(let i=0,j=ring.length-1;i<ring.length;j=i++){\n            const [xi,yi]=ring[i], [xj,yj]=ring[j];\n            if(((yi>y)!==(yj>y)) && x<((xj-xi)*(y-yi)/(yj-yi)+xi)) inside=!inside;\n          }\n          return inside;\n        };\n        const inIslandFootprint = point => {\n          const geometry=island.coverageBoundary;\n          const polygons=geometry?.type==='MultiPolygon' ? geometry.coordinates :\n            geometry?.type==='Polygon' ? [geometry.coordinates] : [];\n          return polygons.some(rings=>pointInRing(point,rings[0]) &&\n            !rings.slice(1).some(hole=>pointInRing(point,hole)));\n        };\n        const isReplacedIslandFeature = feature => {\n          const vertices=[];\n          const collect = value => {\n            if(!Array.isArray(value))return;\n            if(typeof value[0]==='number' && typeof value[1]==='number')vertices.push(value);\n            else value.forEach(collect);\n          };\n          collect(feature.geometry?.coordinates);\n          if(!vertices.length)return false;\n          const insideCount=vertices.reduce((n,p)=>n+Number(inIslandFootprint(p)),0);\n          const midpoint=vertices.reduce((a,p)=>[a[0]+p[0],a[1]+p[1]],[0,0]).map(v=>v/vertices.length);\n          return insideCount/vertices.length>0.5 && inIslandFootprint(midpoint);\n        };\n        const mainlandHistory={...historical,features:historical.features.filter(f=>!isReplacedIslandFeature(f))};\n        activeData.addGeoJson(mainlandHistory);\n        islandData=makeDataLayer();\n        islandData.addGeoJson(island);\n        islandData.setStyle(feature=>{\n          const densityClass=feature.getProperty('density_class');\n          const style=styleForClass(densityClass);\n          return {fillColor:style.color,fillOpacity:style.fillOpacity,strokeColor:style.color,\n            strokeOpacity:style.strokeOpacity,strokeWeight:style.strokeWeight,zIndex:3,clickable:false};\n        });";
if(!viewer.includes(historicalOld))throw Error('Island patch historical anchor not found');
viewer=viewer.replace(historicalOld,historicalNew);
const originalNote="One Roosevelt Elk layer. Island and coastal range use BC Wildlife Species Distribution Mapping 1990 Roosevelt polygons — the archived GIS source behind the March 2005 distribution map — including Rare/Occasional range. Mainland EPUs use their latest positive 2013–2023 abundance estimate divided by EPU land area.";
const newNote="One Roosevelt Elk layer. Vancouver Island uses the original BC Wildlife Species Distribution Mapping elk GIS polygons (March 2005 compilation), checked against the 2011 Island map. These historical density classes are generalized and are not current survey data, exact herd locations, or drainage-scale predictions. Mainland BC retains its previous historical polygons and 2013–2023 population-unit estimates unchanged.";
if(!viewer.includes(originalNote))throw Error('Island patch note anchor not found');
viewer=viewer.replace(originalNote,newNote);
if(!viewer.includes('rooseveltMainlandData.addGeoJson(recent)') || !viewer.includes('activeData.addGeoJson(mainlandHistory)') || !viewer.includes('islandData.addGeoJson(island)')) throw Error('Roosevelt mainland isolation check failed');
fs.mkdirSync(path.dirname(assetPath),{recursive:true});
fs.writeFileSync(assetPath,JSON.stringify(source));fs.writeFileSync(viewerPath,viewer);
const htmlPath=path.join('site','species-map','index.html');
let html=fs.readFileSync(htmlPath,'utf8');
const oldLink='<span id="roosevelt-history-link" hidden> · <a href="https://a100.gov.bc.ca/pub/acat/public/viewReport.do?reportId=40140" target="_blank" rel="noopener">1990 BC distribution</a></span>';
const newLink='<span id="roosevelt-history-link" hidden> · <a href="https://www.env.gov.bc.ca/esd/distdata/ecosystems/frpa/Ungulate_Data_and_Maps/shapefiles/shapefiles.zip" target="_blank" rel="noopener">2005 BC elk GIS archive</a> · <a href="https://www2.gov.bc.ca/assets/gov/farming-natural-resources-and-industry/forestry/bc-timber-sales/ems-sfm-certification/business-area/strait-of-georgia/tsg_elk_mgmt_policy_pacific_tsa_former_tfl44-june_2011.pdf" target="_blank" rel="noopener">2011 Island comparison map</a> · <a href="https://www2.gov.bc.ca/assets/gov/environment/plants-animals-and-ecosystems/wildlife-wildlife-habitat/roosevelt_elk_management_plan.pdf" target="_blank" rel="noopener">2015 BC management map</a> · <a href="https://a100.gov.bc.ca/pub/acat/public/viewReport.do?reportId=40140" target="_blank" rel="noopener">1990 distribution archive</a></span>';
if(!html.includes(oldLink))throw Error('Roosevelt source citation anchor not found');
html=html.replace(oldLink,newLink);
fs.writeFileSync(htmlPath,html);
new Function(viewer);
if(!viewer.includes('islandData=makeDataLayer()') || !viewer.includes('activeData.addGeoJson(mainlandHistory)'))throw Error('Island render isolation regression');
console.log('Updated '+source.features.length+' historical Vancouver Island Roosevelt elk polygons, preserved mainland');
