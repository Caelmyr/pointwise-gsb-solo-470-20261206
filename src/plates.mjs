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
