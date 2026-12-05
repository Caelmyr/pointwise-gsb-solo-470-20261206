import {position} from './assembly.mjs';
import {interval} from './transfer.mjs';
export const step=15;
export function mount(kit,side,theta){
 if(!Number.isInteger(theta/step)||Math.abs(theta)>360)throw new RangeError('Fit the assembly on a 15-degree station inside ±360.');
 if(!position(kit,theta,side))throw new RangeError('The connecting rods do not close at that station.');
 return {kit,side,initial:theta,angles:[theta]};
}
export function turn(state,direction){
 if(![-1,1].includes(direction))throw new RangeError('Crank forward or back by one detent.');
 if(state.angles.length>=241)throw new RangeError('This shift holds 240 crank moves.');
 const from=state.angles.at(-1),to=from+step*direction;
 if(!interval(state.kit,from,to).closed)throw new RangeError('No continuous closure along that detent.');
 return {...state,angles:[...state.angles,to]};
}
export function read(state){
 const at=state.angles.at(-1),last=position(state.kit,at,state.side),travelled=step*(state.angles.length-1);
 const ranges=state.angles.slice(1).map((t,i)=>interval(state.kit,state.angles[i],t));
 const first=interval(state.kit,state.initial,state.initial);
 const weakest=ranges.reduce((a,b)=>b.angle<a.angle?b:a,first);
 return {last,travelled,weakest};
}
