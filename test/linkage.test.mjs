import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ground,input,inputPin,intersect,length,output,reach,wrap} from '../src/closure.mjs';
import {position} from '../src/assembly.mjs';
import {interval,sample} from '../src/transfer.mjs';
import {mount,read,turn} from '../src/bench.mjs';
import {compare,plate} from '../src/plates.mjs';
import {csv,open,save} from '../src/archive.mjs';
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-9,`${actual} differs from ${expected}`);
const actions=(state,direction,count)=>Array.from({length:count}).reduce(s=>turn(s,direction),state);
const route=(direction)=>actions(mount('working','open',105),direction,direction===1?10:14);
const pixel=(buffer,x,y)=>buffer.slice((y*24+x)*4,(y*24+x)*4+4);

test('closure | fixed pivot distances and three fitted couplers',()=>assert.deepEqual([ground,input,output,length('working'),length('toggle'),length('narrow')],[5,2,3,4.25,4,3.75]));
test('closure | actual joints stay on both fixed-radius circles',()=>{for(const t of [0,45,105,180,255]){const {a,b,c}=position('working',t,'open');close(Math.hypot(b[0]-a[0],b[1]-a[1]),4.25);close(Math.hypot(b[0]-c[0],b[1]-c[1]),3);}});
test('closure | opposite detents have real reach extremes',()=>assert.deepEqual([reach(0),reach(180)],[3,7]));
test('closure | narrowing preserves both endpoints but removes the middle intersection',()=>{assert.ok(intersect('narrow',105));assert.equal(intersect('narrow',180),null);assert.ok(intersect('narrow',255));});
test('closure | a full revolution restores the same physical input pin',()=>{assert.deepEqual(inputPin(-105),inputPin(255));assert.equal(wrap(-375),345);assert.throws(()=>length('constructor'));});

test('assembly | same angle preserves the two real opposite signed heights',()=>{const a=position('working',0,'open'),b=position('working',0,'crossed');close(a.b[0],b.b[0]);close(a.b[1],-b.b[1]);assert.ok(a.height>0&&b.height<0);});
test('assembly | tangent is a real point shared by its two branches',()=>{const a=position('toggle',180,'open'),b=position('toggle',180,'crossed');assert.deepEqual(a.b,b.b);assert.equal(a.height,0);assert.ok(Object.is(b.height,-0));});
test('assembly | accepts unwrapped physical angle while keeping the actual station',()=>{const a=position('working',-105,'open'),b=position('working',255,'open');assert.deepEqual(a.b,b.b);assert.equal(a.theta,-105);});
test('assembly | no position is fabricated outside both rod circles',()=>assert.equal(position('narrow',180,'crossed'),null));
test('assembly | unknown side and invalid finite angle are refused',()=>{assert.throws(()=>position('working',0,'middle'));assert.throws(()=>position('working',Infinity,'open'));});

test('transfer | entire interval finds a failed interior closure with valid endpoints',()=>{const bad=interval('narrow',105,255);assert.equal(bad.theta,180);assert.equal(bad.closed,false);assert.deepEqual(bad.checked.map(r=>r.closed),[true,true,false]);});
test('transfer | actual toggle angle is zero while closure still exists',()=>assert.deepEqual(sample('toggle',180),{theta:180,closed:true,angle:0}));
test('transfer | both travel directions keep distinct continuous minima',()=>{const a=interval('working',105,255),b=interval('working',105,-105);close(a.angle,30.65037754322097);close(b.angle,44.900527960688976);assert.deepEqual([a.theta,b.theta],[180,0]);});
test('transfer | the same interval has the same minimum in reversed traversal',()=>{close(interval('working',-105,105).angle,interval('working',105,-105).angle);assert.throws(()=>interval('working',0,361));});
test('transfer | exact distance extrema bound a full turn',()=>{const p=interval('working',15,375);assert.deepEqual(p.checked.map(x=>x.theta),[15,375,180,360]);assert.equal(p.theta,180);});

test('bench | inspect no-closure detent before changing true history',()=>{const s=actions(mount('narrow','open',105),1,2);assert.equal(s.angles.at(-1),135);assert.throws(()=>turn(s,1));assert.equal(s.angles.length,3);});
test('bench | moves one real detent in the retained assembly branch',()=>{const s=mount('working','crossed',0),r=turn(s,-1);assert.deepEqual(r.angles,[0,-15]);assert.equal(read(r).last.side,'crossed');assert.deepEqual(s.angles,[0]);});
test('bench | permits actual zero-angle station and records bottleneck',()=>{const s=actions(mount('toggle','open',105),1,5);assert.equal(s.angles.at(-1),180);assert.equal(read(s).weakest.angle,0);});
test('bench | same physical finish has different mileage and minimum angle',()=>{const a=read(route(1)),b=read(route(-1));assert.deepEqual(a.last.b,b.last.b);assert.deepEqual([a.travelled,b.travelled,a.weakest.theta,b.weakest.theta],[150,210,180,0]);});
test('bench | rejects illegal fit, non-detent turn and overfilled archive',()=>{assert.throws(()=>mount('working','open',104));assert.throws(()=>mount('narrow','open',180));assert.throws(()=>turn(route(1),0));assert.throws(()=>turn(actions(mount('working','open',0),1,240),1));});

test('plates | same joint image can accompany different actual drive history',()=>{const a=route(1),b=route(-1);assert.deepEqual(plate(a,'joints'),plate(b,'joints'));assert.equal(compare(a,'drive',plate(b,'drive')),'Plate disagrees with this original.');});
test('plates | real opaque zero and transparent missing stay separate',()=>{const s=route(1),p=plate(s,'joints');assert.deepEqual(pixel(p,6,1),[128,0,55,255]);assert.equal(compare(s,'joints',p),'Original plate verified.');p[(24+6)*4+3]=0;assert.equal(compare(s,'joints',p),'Awaiting original pixels.');});
test('plates | drive records its own unwrapped station and whole mileage',()=>{const r=plate(route(-1),'drive');assert.deepEqual(pixel(r,2,2),[127,151,76,255]);assert.deepEqual(pixel(r,3,2),[128,210,77,255]);});
test('plates | selector guards native shape and original role',()=>{const s=route(1),p=plate(s,'drive');assert.equal(p.length,768);assert.equal(compare(s,'joints',p),'Plate disagrees with this original.');assert.throws(()=>compare(s,'drive',p.slice(4)));});
test('plates | ordinary joint images retain their fitted assembly mark',()=>{const a=plate(mount('working','open',0),'joints'),b=plate(mount('working','crossed',0),'joints');assert.deepEqual(pixel(a,2,6),[1,0,94,255]);assert.deepEqual(pixel(b,2,6),[2,0,94,255]);});

test('archive | true mid-route source opens with its branch and continues',()=>{const s=actions(mount('working','crossed',105),-1,5),r=open(save(s,[])).current;assert.deepEqual(r,s);assert.equal(turn(r,-1).angles.at(-1),15);assert.equal(turn(r,-1).side,'crossed');});
test('archive | actual source path cannot jump to a later valid pose',()=>{const data=JSON.parse(save(route(1),[]));data.current.angles[1]=135;assert.throws(()=>open(JSON.stringify(data)));});
test('archive | older physical branch and drive image remain accessible',()=>{const a=route(1),b=route(-1),r=open(save(a,[b]));assert.deepEqual(plate(r.kept[0],'drive'),plate(b,'drive'));assert.notDeepEqual(plate(r.kept[0],'drive'),plate(r.current,'drive'));});
test('archive | CSV preserves every detent instead of normalized start and end',()=>{const data=csv(route(-1)).trim().split('\n');assert.equal(data.length,16);assert.equal(data[1].split(',')[1],'105');assert.equal(data.at(-1).split(',')[1],'-105');});
test('archive | invalid format and attempt beyond rods fail persistence replay',()=>{assert.throws(()=>open('{}'));const d=JSON.parse(save(actions(mount('narrow','open',105),1,2),[]));d.current.angles.push(150);assert.throws(()=>open(JSON.stringify(d)));});
