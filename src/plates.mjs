import {wrap} from './closure.mjs';
import {read} from './bench.mjs';
import {sample} from './transfer.mjs';
export const width=24,height=8;
const background=Object.freeze([231,236,236,255]);
function code(value,tag,scale=100){const bits=32768+Math.round(value*scale);return [bits>>8,bits&255,tag,255];}
export function plate(state,role){
 if(!['joints','drive'].includes(role))throw new RangeError('Choose a joint or drive plate.');
 const buf=Array.from({length:width*height},()=>background),put=(x,y,p)=>{buf[y*width+x]=p;};
 const {last,weakest,travelled}=read(state);
 if(role==='joints'){
  [last.a,last.b,last.c].flat().forEach((n,i)=>put(i+1,1,code(n,50+i)));
  put(7,1,code(last.height,56));put(1,6,[83,132,154,255]);
 }else{
  [state.initial,last.theta,travelled,weakest.theta].forEach((n,i)=>put(i+1,2,code(n,75+i,1)));
  put(5,2,code(sample(state.kit,last.theta).angle,79));put(6,2,code(weakest.angle,80));
  put(1,6,[143,105,79,255]);
 }
 put(2,6,[last.side==='open'?1:2,wrap(last.theta)/15,94,255]);
 return buf.flat();
}
export function compare(state,role,provided){
 const expected=plate(state,role);
 if(provided.length!==expected.length)throw new RangeError('Use a native 24 × 8 plate.');
 let missing=false;
 for(let i=0;i<expected.length;i+=4){
  if(provided[i+3]===0){missing=true;continue;}
  if(provided.slice(i,i+4).some((n,j)=>n!==expected[i+j]))return 'Plate disagrees with this original.';
 }
 return missing?'Awaiting original pixels.':'Original plate verified.';
}

// Work-order originals reuse the native 24 × 8 sheet. Every original pixel of
// the ordinary plate is kept; the order header occupies unused cells so the row
// and column coordinates of all existing joint and drive fields stay put.
const stampCells=Object.freeze([
 [1,0,'shift',1],[2,0,'edition',1],[3,0,'arcSign',1],[4,0,'start',1],[5,0,'target',1],[6,0,'moves',1],[7,0,'floor',100],
]);
export function orderPlate(order,role){
 const buf=plate(order.actual,role).slice();
 const values={shift:Number(order.shift),edition:order.edition,arcSign:order.sign,start:order.initial,target:order.target,moves:order.movesPlanned,floor:order.floor};
 const put=(x,y,p)=>{const i=(y*width+x)*4;for(let k=0;k<4;k++)buf[i+k]=p[k];};
 for(const [x,y,key,scale] of stampCells)put(x,y,code(values[key],90+stampCells.findIndex(c=>c[2]===key),scale));
 return buf;
}
export function decodeHeader(provided){
 if(provided.length!==width*height*4)throw new RangeError('Use a native 24 × 8 plate.');
 const at=(x,y)=>{const i=(y*width+x)*4;return provided[i]*256+provided[i+1]-32768;};
 const out={};
 for(const [x,y,key] of stampCells){
  const alpha=provided[(y*width+x)*4+3];
  if(alpha===0)return null;
  out[key]=at(x,y);
 }
 out.floor=out.floor/100;
 return out;
}
function headerOf(order){
 return {shift:Number(order.shift),edition:order.edition,arcSign:order.sign,start:order.initial,target:order.target,moves:order.movesPlanned,floor:order.floor};
}
// A received original may be swapped in alone: its mechanical pixels are checked
// against the live order, and its header is checked against the shift identity.
// The stamped header cells are not mechanical fields, so they are excluded from
// the closure comparison and audited separately.
export function compareOrderPlate(order,role,provided){
 if(provided.length!==width*height*4)throw new RangeError('Use a native 24 × 8 plate.');
 const expected=plate(order.actual,role);
 const stamped=new Set(stampCells.map(([x,y])=>y*width+x));
 let missing=false;
 for(let idx=0;idx<width*height;idx++){
  const i=idx*4;
  if(stamped.has(idx))continue;
  if(provided[i+3]===0){missing=true;continue;}
  if(provided.slice(i,i+4).some((n,j)=>n!==expected[i+j]))return 'Plate disagrees with this original.';
 }
 const header=decodeHeader(provided);
 if(header===null)return missing?'Awaiting original pixels.':'Plate disagrees with this original.';
 const want=headerOf(order);
 if(Object.keys(want).some(k=>header[k]!==want[k]))return 'Plate shift, edition or arc disagrees with this order.';
 return missing?'Awaiting original pixels.':'Original plate verified.';
}
// The two upgraded originals of one shift are checked together: both must carry
// the identical shift number, edition and exact arc before either is accepted.
export function verifyOrderPair(order,joints,drive){
 const results={
  joints:compareOrderPlate(order,'joints',joints),
  drive:compareOrderPlate(order,'drive',drive),
 };
 const hj=decodeHeader(joints),hd=decodeHeader(drive);
 let paired=false;
 if(hj&&hd&&['shift','edition','arcSign','start','target','moves','floor'].every(k=>hj[k]===hd[k]))paired=true;
 const awaiting=[results.joints,results.drive].includes('Awaiting original pixels.');
 return {...results,paired,status:!paired?'Plate pair does not share one shift identity and arc.':awaiting?'Awaiting original pixels.':'Order pair verified.'};
}
