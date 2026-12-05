import {mount,step,turn} from './bench.mjs';
import {interval,sample} from './transfer.mjs';
import {read} from './bench.mjs';

export const minTransmission=28;
export const orderVersion='link-swing-order@1';
const targetPhysical=255;
const twoRoutes=Object.freeze([
 {sign:1,start:105,end:255,moves:10},
 {sign:-1,start:105,end:-105,moves:14},
]);

// A candidate is evaluated by walking the real detents and reading the actual
// minimum transmission angle inside every real angular segment. No preview is
// ever written into a work order ledger; this only describes a possible route.
function buildCandidate(kit,side,candidate){
 const segments=[];
 let angle=candidate.start,closed=true,failure=null;
 try{
  for(let i=0;i<candidate.moves;i++){
   const from=angle,to=from+step*candidate.sign,check=interval(kit,from,to);
   segments.push({from,to,closed:check.closed,angle:check.angle,theta:check.theta});
   if(!check.closed){closed=false;failure={from,to,theta:check.theta};break;}
   angle=to;
  }
 }catch(error){closed=false;failure={from:angle,theta:angle,error:error.message};}
 const travelled=step*(closed?candidate.moves:segments.filter(s=>s.closed).length);
 const weakest=segments.filter(s=>s.closed).reduce((a,b)=>a===null||b.angle<a.angle?b:a,null);
 return {
  ...candidate,
  arc:candidate.sign===1?'forward':'reverse',
  closed,
  failure,
  segments,
  travelled,
  weakest:weakest&&{theta:weakest.theta,angle:weakest.angle},
  endPhysical:targetPhysical,
  meetsTransmission:closed&&weakest!==null&&weakest.angle>=minTransmission,
 };
}

export function planRoutes(kit='working',side='open'){
 return twoRoutes.map(c=>buildCandidate(kit,side,c));
}

// Selection policy, explainable from the whole per-segment angle ledger rather
// than a final photo, nearest angle, average, or a single tail sample:
//   1. reject any route whose real angular segments do not all close;
//   2. reject any route whose real weakest transmission angle is below 28 deg;
//   3. among the routes that genuinely work, take the smallest total travel;
//   4. ties in travel break toward the larger weakest transmission angle.
// The returned record names the actual weakest station of the chosen route and
// keeps every rejected candidate so the trade-off can be audited.
export function selectRoute(kit='working',side='open'){
 const candidates=planRoutes(kit,side);
 const feasible=candidates.filter(c=>c.closed&&c.meetsTransmission);
 if(feasible.length===0)throw new RangeError('No actual route keeps closure and the 28-degree transmission floor.');
 const chosen=feasible.reduce((best,c)=>{
  if(c.travelled<best.travelled)return c;
  if(c.travelled===best.travelled&&c.weakest.angle>best.weakest.angle)return c;
  return best;
 });
 return {
  policy:{
   floor:minTransmission,
   rule:'closure first, transmission floor second, least total travel third, larger weakest angle as tie-break',
   feasible:feasible.map(c=>({arc:c.arc,travelled:c.travelled,weakest:c.weakest})),
   rejected:candidates.filter(c=>!feasible.includes(c)).map(c=>({arc:c.arc,closed:c.closed,failure:c.failure,weakest:c.weakest})),
  },
  chosen:{arc:chosen.arc,sign:chosen.sign,start:chosen.start,end:chosen.end,moves:chosen.moves,travelled:chosen.travelled,weakest:chosen.weakest,segments:chosen.segments},
  candidates,
 };
}

export function openOrder(kit,side,shift,{plan=null}={}){
 const decision=plan??selectRoute(kit,side);
 const chosen=decision.chosen;
 const state=mount(kit,side,chosen.start);
 return {
  version:orderVersion,
  kit,side,
  shift:String(shift),
  edition:1,
  initial:chosen.start,
  target:chosen.end,
  targetPhysical,
  arc:chosen.arc,
  sign:chosen.sign,
  movesPlanned:chosen.moves,
  floor:minTransmission,
  weakestPlanned:chosen.weakest,
  decision,
  actual:state,
  signed:false,
 };
}

// Each crank follows the single selected real arc, one genuine 15-degree detent
// at a time. Reversing against the arc, switching rods or assembly, overshooting
// the target, or crossing a real closure gap is refused before the ledger moves.
export function crank(order,direction){
 if(order.signed)throw new RangeError('A signed order is closed; start a new shift.');
 if(![1,-1].includes(direction))throw new RangeError('Crank forward or back by one detent.');
 if(direction!==order.sign)throw new RangeError('That detent reverses the selected actual arc.');
 const from=order.actual.angles.at(-1);
 if(from===order.target)throw new RangeError('The order already reached its target pose.');
 const to=from+step*direction;
 const check=interval(order.kit,from,to);
 if(!check.closed)throw new RangeError('No continuous closure along that detent; the gap cannot be crossed.');
 return {...order,actual:turn(order.actual,direction)};
}

export function progress(order){
 const done=order.actual.angles.length-1;
 const info=read(order.actual);
 return {
  done,
  planned:order.movesPlanned,
  remaining:order.movesPlanned-done,
  current:order.actual.angles.at(-1),
  travelled:info.travelled,
  weakest:info.weakest,
  complete:done===order.movesPlanned,
 };
}

export function isComplete(order){
 const p=progress(order);
 if(!p.complete)return false;
 if(order.actual.kit!==order.kit||order.actual.side!==order.side)return false;
 if(order.actual.angles.at(-1)!==order.target)return false;
 if(order.actual.angles.some((t,i)=>i===0?t!==order.initial:t-order.actual.angles[i-1]!==step*order.sign))return false;
 return order.actual.angles.every(t=>sample(order.kit,t).closed);
}

// Real bench reproduction of the two distinct 4.00 / 3.75 phenomena. The toggle
// rack reaches a genuine closed zero transmission angle; the narrow rack has
// material at both arc endpoints but its detent into the gap has no closure.
// The zero and the no-solution case are returned separately, never merged.
export function reproduceToggleZero(){
 let state=mount('toggle','open',105);
 const ledger=[105];
 for(let i=0;i<5;i++){state=turn(state,1);ledger.push(state.angles.at(-1));}
 const at=sample('toggle',180);
 if(!at.closed||at.angle!==0)throw new RangeError('The true toggle zero was not reproduced.');
 return {kit:'toggle',ledger,zero:{theta:180,angle:0,closed:true},state};
}

export function reproduceNarrowGap(){
 let state=mount('narrow','open',105);
 const ledger=[105];let refusal=null;
 while(state.angles.at(-1)<255){
  const from=state.angles.at(-1);
  const check=interval('narrow',from,from+step);
  if(!check.closed){refusal={from,to:from+step,theta:check.theta};break;}
  state=turn(state,1);ledger.push(state.angles.at(-1));
 }
 const endpoints={start:sample('narrow',105),end:sample('narrow',255),middle:sample('narrow',180)};
 if(!refusal||endpoints.start.closed!==true||endpoints.end.closed!==true||endpoints.middle.closed!==false){
  throw new RangeError('The narrow closure gap was not reproduced.');
 }
 return {kit:'narrow',ledger,refusal,endpoints,state};
}
