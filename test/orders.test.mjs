import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mount,read,turn} from '../src/bench.mjs';
import {interval,sample} from '../src/transfer.mjs';
import {position} from '../src/assembly.mjs';
import {crank,isComplete,minTransmission,openOrder,planRoutes,progress,reproduceNarrowGap,reproduceToggleZero,selectRoute} from '../src/orders.mjs';
import {compareOrderPlate,decodeHeader,orderPlate,plate as plainPlate,verifyOrderPair,width,height} from '../src/plates.mjs';
import {openOrderFile,orderCsv,pendingSupplements,rejectForeignOriginal,saveOrder,signOrder} from '../src/orderArchive.mjs';

const pixel=(buffer,x,y)=>buffer.slice((y*width+x)*4,(y*width+x)*4,(y*width+x)*4+4);
const drive=(o,d,n)=>Array.from({length:n}).reduce(q=>crank(q,d),o);

test('order | both real arcs reach the identical physical pose with the original rods',()=>{
 const fwd=drive(openOrder('working','open',447),1,10);
 // the reverse route is walked through the ordinary bench to the same physical finish
 const reverseBench=(()=>{let s=mount('working','open',105);for(let i=0;i<14;i++)s=turn(s,-1);return s;})();
 assert.equal(progress(fwd).complete,true);
 assert.deepEqual(fwd.actual.angles,[105,120,135,150,165,180,195,210,225,240,255]);
 const a=read(fwd.actual).last.b,b=position('working',-105,'open').b;
 assert.deepEqual(a,b);
 assert.deepEqual(b,position('working',reverseBench.angles.at(-1),'open').b);
 assert.ok(fwd.actual.kit==='working'&&fwd.actual.side==='open');
 assert.deepEqual([fwd.target,fwd.targetPhysical],[255,255]);
});

test('order | every real segment closes and keeps the 28-degree transmission floor',()=>{
 const decision=selectRoute();
 for(const c of decision.candidates){
  assert.equal(c.closed,true);
  assert.ok(c.segments.length===c.moves);
  assert.ok(c.segments.every(s=>s.closed));
  assert.ok(c.weakest.angle>=minTransmission);
 }
 const order=openOrder('working','open',447);
 for(let i=0;i<10;i++){
  const from=order.actual.angles.at(-1);
  assert.ok(interval(order.kit,from,from+15).angle>=minTransmission);
  Object.assign(order,crank(order,1));
 }
});

test('order | policy chooses one route on full-segment evidence and names the true weakest station',()=>{
 const d=selectRoute();
 assert.equal(d.chosen.arc,'forward');
 assert.deepEqual(d.chosen.weakest,{theta:180,angle:30.65037754322097});
 assert.equal(d.chosen.travelled,150);
 const reverse=d.candidates.find(c=>c.arc==='reverse');
 assert.deepEqual(reverse.weakest,{theta:0,angle:44.900527960688976});
 assert.equal(reverse.travelled,210);
 // explainable trade-off: forward wins on travel despite the lower weakest angle
 assert.ok(d.policy.feasible.map(f=>f.arc).includes('reverse'));
 assert.equal(d.policy.rule.includes('least total travel'),true);
 // endpoint-only, nearest, average or tail-only metrics cannot reproduce the choice
 const tail=reverse.segments.at(-1).angle;
 assert.ok(tail>d.chosen.weakest.angle);
});

test('order | detents are walked for real; preview plans never mutate a ledger',()=>{
 const before=openOrder('working','open',447);
 planRoutes();selectRoute();
 assert.deepEqual(before.actual.angles,[105]);
 const moved=crank(before,1);
 assert.deepEqual(before.actual.angles,[105]);
 assert.deepEqual(moved.actual.angles,[105,120]);
 assert.throws(()=>crank(moved,-1),/reverses the selected actual arc/);
 assert.throws(()=>crank(drive(before,1,10),1),/already reached its target/);
});

test('order | five detents are retained, the original file reopens and finishes the rest',()=>{
 let order=drive(openOrder('working','open',447),1,5);
 assert.deepEqual(order.actual.angles,[105,120,135,150,165,180]);
 assert.equal(progress(order).remaining,5);
 const reopened=openOrderFile(saveOrder(order));
 assert.deepEqual(reopened.actual.angles,order.actual.angles);
 assert.equal(reopened.shift,'447');
 let finished=reopened;
 for(let i=0;i<5;i++)finished=crank(finished,1);
 assert.deepEqual(finished.actual.angles.at(-1),255);
 assert.equal(isComplete(finished),true);
});

test('order | half-finished progress stays readable but cannot receive the final signature',()=>{
 const half=drive(openOrder('working','open',447),1,5);
 const j=orderPlate(half,'joints'),d=orderPlate(half,'drive');
 assert.throws(()=>signOrder(half,{joints:j,drive:d}),/Final signature withheld/);
 assert.equal(progress(half).complete,false);
 const reopened=openOrderFile(saveOrder(half));
 assert.equal(reopened.signed,false);
 assert.equal(progress(reopened).done,5);
});

test('order | kit change, branch change, back-crank and gap crossing are refused on the real arc',()=>{
 const order=openOrder('working','open',447);
 assert.throws(()=>crank(order,0),/forward or back/);
 // a foreign ledger that swaps rods cannot replay as the same order: once the
 // working-kit ledger reaches a station the narrow rods cannot close, real
 // closure refuses it before any arc identity is considered
 const grown=drive(order,1,4);
 const tampered=JSON.parse(saveOrder(grown));
 tampered.order.kit='narrow';
 assert.throws(()=>openOrderFile(JSON.stringify(tampered)),/do not close/);
 // switching assembly breaks the recorded branch identity
 const branch=JSON.parse(saveOrder(drive(order,1,3)));
 branch.order.side='crossed';
 assert.throws(()=>openOrderFile(JSON.stringify(branch)));
 // reverse-crank extra travel against the selected forward arc
 assert.throws(()=>crank(drive(order,1,2),-1),/reverses/);
 // the narrow gap itself cannot be crossed: the first blocked detent is the
 // move whose endpoint station 150 falls inside the 145.91-214.09 gap
 const gap=reproduceNarrowGap();
 assert.deepEqual(gap.refusal,{from:135,to:150,theta:150});
});

test('order | true zero transmission and the narrow no-solution gap are reproduced separately',()=>{
 const z=reproduceToggleZero();
 assert.deepEqual(z.zero,{theta:180,angle:0,closed:true});
 assert.deepEqual(z.ledger,[105,120,135,150,165,180]);
 assert.equal(sample('toggle',180).angle,0);
 const g=reproduceNarrowGap();
 assert.equal(g.endpoints.start.closed&&g.endpoints.end.closed,true);
 assert.equal(g.endpoints.middle.closed,false);
 assert.deepEqual(g.ledger,[105,120,135]);
 // the two phenomena are never merged: zero is a closed sample, gap middle is null-angled
 assert.notDeepEqual(sample('toggle',180),sample('narrow',180));
 assert.equal(sample('narrow',180).angle,null);
 const pending=pendingSupplements();
 assert.equal(pending.trueZero.angle,0);
 assert.equal(pending.narrowGap.endpoints.middle,false);
});

test('order plates | stay 24x8, keep every original pixel coordinate and add only header cells',()=>{
 const order=drive(openOrder('working','open',447),1,10);
 const j=orderPlate(order,'joints'),d=orderPlate(order,'drive');
 assert.equal(j.length,width*height*4);
 assert.equal(d.length,width*height*4);
 // original joint row-1 fields are byte-identical to the ordinary plate
 const ordinary=plainPlate(order.actual,'joints');
 for(let x=1;x<=7;x++)assert.deepEqual(pixel(j,x,1),pixel(ordinary,x,1));
 assert.deepEqual(pixel(j,1,6),pixel(ordinary,1,6));
 assert.deepEqual(pixel(j,2,6),pixel(ordinary,2,6));
 // original drive row-2 fields unchanged
 const od=plainPlate(order.actual,'drive');
 for(let x=1;x<=6;x++)assert.deepEqual(pixel(d,x,2),pixel(od,x,2));
 // header decodes to the exact shift, edition and arc
 assert.deepEqual(decodeHeader(j),{shift:447,edition:1,arcSign:1,start:105,target:255,moves:10,floor:28});
 assert.deepEqual(decodeHeader(d),decodeHeader(j));
});

test('order plates | each original swaps in alone and verifies closure, angles, branch and progress',()=>{
 const order=drive(openOrder('working','open',447),1,7);
 const j=orderPlate(order,'joints'),d=orderPlate(order,'drive');
 assert.equal(compareOrderPlate(order,'joints',j),'Original plate verified.');
 assert.equal(compareOrderPlate(order,'drive',d),'Original plate verified.');
 // mechanical tampering is caught on either plate alone
 const bad=j.slice();bad[(1*width+1)*4+1]^=1;
 assert.equal(compareOrderPlate(order,'joints',bad),'Plate disagrees with this original.');
 // progress consistency is encoded via target/moves header
 const other=drive(openOrder('working','open',447),1,6);
 assert.equal(compareOrderPlate(other,'drive',d),'Plate disagrees with this original.');
});

test('order plates | same-end old plate and same-arc foreign edition are rejected, not countersigned',()=>{
 const fwd=drive(openOrder('working','open',447),1,10);
 // The reverse arc ends at the same physical B. Stamp that mechanically equal
 // image with the foreign shift identity; mechanics match, the header must reject.
 let reverse=mount('working','open',105);for(let i=0;i<14;i++)reverse=turn(reverse,-1);
 assert.deepEqual(position('working',-105,'open').b,position('working',255,'open').b);
 const foreign={...openOrder('working','open',448),actual:reverse,target:-105,sign:-1,arc:'reverse',movesPlanned:14};
 const foreignJoints=orderPlate(foreign,'joints');
 const onReceiving=compareOrderPlate(fwd,'joints',foreignJoints);
 assert.equal(onReceiving,'Plate shift, edition or arc disagrees with this order.');
 const rejected=rejectForeignOriginal(fwd,foreign,'joints',foreignJoints);
 assert.equal(rejected.status,'rejected');
 assert.equal(rejected.foreign.arc,'reverse');
 // an older edition of the same forward arc also fails the identity check
 const oldEdition={...fwd,edition:0};
 const oldPlate=orderPlate(oldEdition,'drive');
 assert.equal(compareOrderPlate(fwd,'drive',oldPlate),'Plate shift, edition or arc disagrees with this order.');
 // pair verification requires both plates to share one identity
 assert.equal(verifyOrderPair(fwd,orderPlate(fwd,'joints'),oldPlate).paired,false);
});

test('order plates | opaque true zero and transparent missing stay distinct and block or pass signing',()=>{
 const full=drive(openOrder('working','open',447),1,10);
 let j=orderPlate(full,'joints'),d=orderPlate(full,'drive');
 const pair=verifyOrderPair(full,j,d);
 assert.equal(pair.status,'Order pair verified.');
 const signed=signOrder(full,{joints:j,drive:d});
 assert.equal(signed.status,'signed');
 assert.deepEqual(signed.finish,position('working',255,'open').b);
 // transparent pixel => pending supplement, never a signature
 const missing=j.slice();missing[(1*width+1)*4+3]=0;
 const pending=signOrder(full,{joints:missing,drive:d});
 assert.equal(pending.status,'pending');
 assert.match(pending.reason,/transparent|missing/i);
 assert.equal(compareOrderPlate(full,'joints',missing),'Awaiting original pixels.');
 // signed order cannot be cranked further
 assert.throws(()=>crank({...full,signed:true},1),/signed order is closed/);
});

test('order plates | reverse arc encodes its negative sign and target in the header',()=>{
 const reverse=planRoutes().find(c=>c.arc==='reverse');
 let actual=mount('working','open',105);for(let i=0;i<14;i++)actual=turn(actual,-1);
 const order={version:'link-swing-order@1',kit:'working',side:'open',shift:'448',edition:1,initial:105,target:-105,targetPhysical:255,arc:'reverse',sign:-1,movesPlanned:14,floor:28,weakestPlanned:reverse.weakest,actual,signed:false};
 const j=orderPlate(order,'joints'),d=orderPlate(order,'drive');
 assert.deepEqual(decodeHeader(j),{shift:448,edition:1,arcSign:-1,start:105,target:-105,moves:14,floor:28});
 assert.deepEqual(decodeHeader(d),decodeHeader(j));
 assert.equal(compareOrderPlate(order,'drive',d),'Original plate verified.');
});

test('order archive | replay enforces the real angle order and refuses jumps',()=>{
 const order=drive(openOrder('working','open',447),1,4);
 const data=JSON.parse(saveOrder(order));
 data.order.angles[2]=165;
 assert.throws(()=>openOrderFile(JSON.stringify(data)),/does not follow the actual arc/);
 const bad=JSON.parse(saveOrder(order));bad.version='link-swing-order-shift@2';
 assert.throws(()=>openOrderFile(JSON.stringify(bad)),/original Link Swing order/);
});

test('order archive | CSV keeps the actual detent order including the five-stop midpoint',()=>{
 const order=drive(openOrder('working','open',447),1,5);
 const rows=orderCsv(order).trim().split('\n');
 assert.equal(rows.length,7);
 assert.equal(rows[1].split(',')[1],'105');
 assert.equal(rows.at(-1).split(',')[1],'180');
 const full=drive(openOrder('working','open',447),1,10);
 assert.equal(orderCsv(full).trim().split('\n').length,12);
});

test('order archive | earlier signed shifts remain re-openable and keep their identity',()=>{
 const full=drive(openOrder('working','open',447),1,10);
 const signed=signOrder(full,{joints:orderPlate(full,'joints'),drive:orderPlate(full,'drive')});
 const stored={...full,signed:true};
 const reopened=openOrderFile(saveOrder(stored));
 assert.equal(reopened.signed,true);
 assert.equal(reopened.shift,signed.shift);
 assert.equal(reopened.arc,'forward');
 assert.deepEqual(reopened.actual.angles,full.actual.angles);
});
