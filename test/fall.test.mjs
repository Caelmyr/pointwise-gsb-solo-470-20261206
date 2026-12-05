import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mountGrains,destinations} from '../src/stock.mjs';
import {readyCells,topple} from '../src/fall.mjs';
import {mount,advance,snapshot} from '../src/press.mjs';
import {oldFrame,readingsCsv} from '../src/records.mjs';
import {save,reopen} from '../src/archive.mjs';

const fast=[[0,2,4,6,8],[1,3,4,5,7],[4]];
const slow=[[0],[2],[4,6],[1,3,4],[5,7],[4,8]];
const stable=[3,2,3,2,0,2,3,2,3];
const run=(beats,id='kite')=>beats.reduce(advance,mount(id));
const png=state=>oldFrame(state.heights,state.edgeTotals);

test('stock | the two stock trays have independent native counts',()=>{
  assert.deepEqual(mountGrains('kite'),[5,1,5,1,8,1,5,1,5]);
  assert.deepEqual(mountGrains('loam'),[3,3,3,3,4,3,3,3,3]);
});
test('stock | mounting makes a fresh copy',()=>{const tray=mountGrains('kite'); tray[0]=0; assert.equal(mountGrains('kite')[0],5);});
test('stock | unknown stock cannot silently substitute',()=>assert.throws(()=>mountGrains('constructor'),RangeError));
test('stock | corner retains ordered exit directions',()=>assert.deepEqual(destinations(0),[-1,1,3,-1]));
test('stock | opposite edge has a different physical port',()=>assert.deepEqual(destinations(8),[5,-1,-1,7]));

test('fall | fresh outgoing grains cannot make a cell eligible in the same beat',()=>{
  assert.throws(()=>topple(mountGrains('loam'),[4,1]),RangeError);
  assert.ok(readyCells(topple(mountGrains('loam'),[4]).heights).includes(1));
});
test('fall | toppling one high cell twice in a beat is illegal',()=>assert.throws(()=>topple(mountGrains('kite'),[4,4]),RangeError));
test('fall | reject out-of-range or empty firing',()=>{
  for(const picks of [[],[-1],[9],[0.5],null]) assert.throws(()=>topple(mountGrains('kite'),picks),RangeError);
});
test('fall | neighbor deliveries are additive when selected together',()=>{
  assert.deepEqual(topple(mountGrains('kite'),fast[0]),{heights:[1,4,1,4,4,4,1,4,1],emitted:[2,2,2,2]});
});
test('fall | order within one beat preserves the original result',()=>{
  const tray=mountGrains('kite'); assert.deepEqual(topple(tray,fast[0]),topple(tray,[...fast[0]].reverse()));
  assert.equal(tray[4],8);
});
test('fall | firing the central cell does not discharge to a port',()=>assert.deepEqual(topple(mountGrains('kite'),[4]).emitted,[0,0,0,0]));

test('press | fast and quiet actual runs reach one terminal board with different peaks',()=>{
  const short=run(fast), quiet=run(slow);
  assert.deepEqual([short.heights,quiet.heights],[stable,stable]);
  assert.deepEqual([short.beats.length,short.peak,quiet.beats.length,quiet.peak],[3,8,6,2]);
});
test('press | equal port totals do not erase earlier real discharge',()=>{
  const short=run(fast), quiet=run(slow);
  assert.deepEqual([short.edgeTotals,quiet.edgeTotals],[[3,3,3,3],[3,3,3,3]]);
  assert.deepEqual([short.beats.map(beat=>beat.load),quiet.beats.map(beat=>beat.load)],[[8,4,0],[2,2,2,2,2,2]]);
});
test('press | check mass balance after every step',()=>{
  for(const plan of [fast,slow]){
    let state=mount('kite');
    for(const picks of plan){state=advance(state,picks);assert.equal([...state.heights,...state.edgeTotals].reduce((a,b)=>a+b,0),32);}
  }
});
test('press | initial readiness only includes actual source holdings',()=>assert.deepEqual(snapshot(mount('loam')).ready,[4]));
test('press | final tray has no ready cell',()=>assert.deepEqual(snapshot(run(fast)).ready,[]));

test('records | two distinct completed logs make byte-identical old frame pixels',()=>{
  const short=run(fast), quiet=run(slow);
  assert.deepEqual(png(short),png(quiet));
  assert.notEqual(readingsCsv(short),readingsCsv(quiet));
});
test('records | all terminal cell counts retain separate native pixels',()=>{
  const pixels=png(run(fast));
  assert.equal(pixels.length,25*4);
  stable.forEach((height,index)=>assert.equal(pixels[((Math.floor(index/3)+1)*5+index%3+1)*4],86+height*12));
});
test('records | the four independently mapped native ports carry real counts',()=>{
  const pixels=png(advance(mount('kite'),[0]));
  assert.deepEqual([2,14,22,10].map(index=>pixels[index*4]),[167,152,152,167]);
});
test('records | CSV preserves side count, total and the nine subsequent heights',()=>{
  assert.equal(new Set(readingsCsv(run(fast)).split('\n')[0].split(',')).size,16);
  assert.equal(readingsCsv(run(fast)).split('\n')[1],'1,ACEGI,2,2,2,2,8,1,4,1,4,4,4,1,4,1');
});
test('records | mounting a fresh tray produces a header only',()=>assert.equal(readingsCsv(mount('kite')).trim().split('\n').length,1));

test('archive | reopening actual early beats can continue the same quiet run',()=>{
  const restored=reopen(save(run(slow.slice(0,2))));
  assert.deepEqual(slow.slice(2).reduce(advance,restored),run(slow));
});
test('archive | import cannot override arithmetic with derived fields',()=>{
  const file=JSON.parse(save(run(fast)));
  file.heights=[99]; file.peak=0; file.edgeTotals=[99,0,0,0];
  assert.deepEqual(reopen(JSON.stringify(file)),run(fast));
});
test('archive | file cannot fire a cell newly ready within the original beat',()=>{
  assert.throws(()=>reopen(JSON.stringify({version:'grain-fall-v1',tray:'loam',beats:[[4,1]]})),RangeError);
});
test('archive | reject legacy or malformed file data',()=>{
  for(const text of ['{}','null','no','{"version":"grain-fall-v1","tray":"kite","beats":[[]]}']) assert.throws(()=>reopen(text));
});
test('archive | completed file round trip preserves every actual beat',()=>assert.deepEqual(reopen(save(run(fast))),run(fast)));

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const panel=readFileSync(new URL('../src/panel.mjs',import.meta.url),'utf8');
test('panel | selection and fire-all controls call the real press independently',()=>{
  assert.match(panel,/fire\(\[\.\.\.pending\]\)/); assert.match(panel,/fire\(snapshot\(state\).ready\)/);
  assert.match(panel,/state=advance\(state,picks\)/);
});
test('panel | file input and save are accessible normal controls',()=>{
  assert.match(html,/label class="file" for="open"/); assert.match(html,/id="open" type="file"/); assert.match(panel,/state=reopen\(await file.text\(\)\)/);
});
test('panel | both normal downloads use state-derived outputs',()=>{
  assert.match(panel,/oldFrame\(state.heights,state.edgeTotals\)/); assert.match(panel,/readingsCsv\(state\)/);
});
test('panel | native canvas has the five by five edge and field frame',()=>assert.match(html,/id="native" width="5" height="5"/));
test('panel | rendering keeps tentative selection separate from completed beats',()=>{
  assert.match(panel,/cell\.setAttribute\('aria-pressed',String\(pending\.has\(index\)\)\)/);
  assert.match(panel,/byId\('beats'\)\.textContent=run\.beats\.length/);
  assert.match(panel,/byId\('apply'\)\.disabled=!pending\.size/);
});
