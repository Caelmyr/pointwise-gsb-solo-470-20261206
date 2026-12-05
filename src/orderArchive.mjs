import {crank,isComplete,openOrder,orderVersion,progress,reproduceNarrowGap,reproduceToggleZero,selectRoute} from './orders.mjs';
import {compareOrderPlate,verifyOrderPair} from './plates.mjs';
import {position} from './assembly.mjs';
import {sample} from './transfer.mjs';
const fileVersion='link-swing-order-shift@1';

function replayOrder(record){
 if(!record||record.version!==orderVersion)throw new RangeError('Open an original Link Swing work order.');
 if(!Array.isArray(record.angles)||record.angles.length<1||record.angles[0]!==record.initial)throw new RangeError('The actual angle ledger is invalid.');
 // Check every recorded detent against the named rods and assembly first, so a
 // swapped kit is refused on real closure grounds before any planning or arc
 // identity is consulted.
 for(const theta of record.angles){
  if(!position(record.kit,theta,record.side))throw new RangeError(`The connecting rods do not close at recorded station ${theta}.`);
 }
 // The signed B height is the branch signature. Recomputed heights must match
 // the signed ledger; a side swap in the record mirrors every non-tangent
 // height and is refused here even though both branches geometrically close.
 if(Array.isArray(record.heights)&&record.heights.length===record.angles.length){
  record.angles.forEach((theta,i)=>{
   const h=position(record.kit,theta,record.side).height;
   if(Math.sign(h)!==Math.sign(record.heights[i])&&!(h===0&&record.heights[i]===0)){
    throw new RangeError(`Station ${theta} is on the opposite assembly branch from the ledger.`);
   }
  });
 }
 let order;
 try{
  order=openOrder(record.kit,record.side,record.shift,{plan:selectRoute(record.kit,record.side)});
 }catch(error){
  throw new RangeError(`The recorded rods or assembly no longer mount: ${error.message}`);
 }
 if(order.arc!==record.arc||order.target!==record.target||order.sign!==record.sign)throw new RangeError('The order arc no longer matches its original route.');
 for(let i=1;i<record.angles.length;i++){
  const expected=record.angles[i-1]+order.sign*15;
  if(record.angles[i]!==expected)throw new RangeError('A recorded detent does not follow the actual arc order.');
  order=crank(order,order.sign);
 }
 order.signed=Boolean(record.signed);
 return order;
}

export const saveOrder=order=>JSON.stringify({
 version:fileVersion,
 order:{
  version:orderVersion,kit:order.kit,side:order.side,shift:order.shift,edition:order.edition,
  initial:order.initial,target:order.target,arc:order.arc,sign:order.sign,movesPlanned:order.movesPlanned,
  floor:order.floor,angles:order.actual.angles.slice(),
  heights:order.actual.angles.map(a=>position(order.kit,a,order.side).height),
  signed:order.signed,
 },
},null,2)+'\n';

export function openOrderFile(data){
 const p=JSON.parse(data);
 if(p?.version!==fileVersion||!p.order)throw new RangeError('Open an original Link Swing order shift.');
 return replayOrder(p.order);
}

// Reopen the original order and recalculate the whole route from the lowest
// point of the process; a half-finished shift is readable but never signable.
export function signOrder(order,{joints,drive}){
 if(!isComplete(order)){
  const p=progress(order);
  throw new RangeError(`Final signature withheld: ${p.remaining} of ${p.planned} detents remain.`);
 }
 const pair=verifyOrderPair(order,joints,drive);
 if(pair.status==='Awaiting original pixels.'){
  return {status:'pending',reason:'Transparent original pixels still missing; supply the true zero/opaque original.',pair};
 }
 if(pair.status!=='Order pair verified.')throw new RangeError(pair.status);
 const each={joints:compareOrderPlate(order,'joints',joints),drive:compareOrderPlate(order,'drive',drive)};
 if(each.joints!=='Original plate verified.'||each.drive!=='Original plate verified.')throw new RangeError('Both order originals must verify before signing.');
 const end=position(order.kit,order.target,order.side);
 return {status:'signed',shift:order.shift,edition:order.edition,arc:order.arc,finish:end.b,pair,each};
}

// A same-end plate from the other arc (or an older edition) shares the physical
// final joint image but carries a different shift identity. The receiving order
// rejects it rather than countersigning the wrong route.
export function rejectForeignOriginal(order,foreignOrder,role,provided){
 // Audited against the receiving order, not the foreign one: the foreign header
 // must never validate here even if its mechanical pixels happen to match.
 const result=compareOrderPlate(order,role,provided);
 if(result==='Original plate verified.'){
  throw new RangeError('The foreign original must not match the receiving order.');
 }
 return {status:'rejected',reason:result,foreign:{shift:foreignOrder.shift,edition:foreignOrder.edition,arc:foreignOrder.arc}};
}

// The pending book keeps the true-zero opaque original distinct from a
// transparent plate whose pixels have not yet arrived.
export function pendingSupplements(){
 const zero=reproduceToggleZero();
 const gap=reproduceNarrowGap();
 return {
  trueZero:{kit:zero.kit,theta:zero.zero.theta,angle:zero.zero.angle,requires:'opaque alpha 255 original, never merged with the narrow no-closure gap'},
  narrowGap:{kit:gap.kit,refusal:gap.refusal,endpoints:{start:gap.endpoints.start.closed,end:gap.endpoints.end.closed,middle:gap.endpoints.middle.closed}},
 };
}

export const orderCsv=order=>['step,degree,assembly,ax,ay,bx,by,cx,cy,signed_height,transfer_angle',
 ...order.actual.angles.map((a,i)=>{const p=position(order.kit,a,order.side);return [i,a,p.side,...p.a,...p.b,...p.c,p.height,sample(order.kit,a).angle].join(',');})].join('\n')+'\n';
