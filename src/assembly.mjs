import {intersect} from './closure.mjs';
export const sides=Object.freeze(['open','crossed']);
export function position(kit,theta,side){
 if(!sides.includes(side)||!Number.isFinite(theta))throw new RangeError('Select an actual assembly and numerical angle.');
 const layout=intersect(kit,theta);
 if(!layout)return null;
 const hand=side==='open'?1:-1;
 const {a,c,lift,base,normal}=layout;
 return {a,b:[base[0]+hand*lift*normal[0],base[1]+hand*lift*normal[1]],c,theta,side,height:hand*lift};
}
