import {length,output,reach} from './closure.mjs';
const DEG=180/Math.PI;
const epsilon=1e-10;
export function sample(kit,theta){
 const b=length(kit),d=reach(theta),hi=b+output,lo=Math.abs(b-output);
 if(d>hi+epsilon||d<lo-epsilon)return {theta,closed:false,angle:null};
 const product=(b*b+output*output-d*d)/(2*b*output);
 return {theta,closed:true,angle:Math.acos(Math.min(1,Math.abs(product)))*DEG};
}
export function interval(kit,from,to){
 if(!Number.isFinite(from)||!Number.isFinite(to)||Math.abs(to-from)>360)throw new RangeError('Check at most one actual revolution at a time.');
 const low=Math.min(from,to),high=Math.max(from,to),critical=[from,to];
 for(let t=Math.ceil(low/180)*180;t<=high;t+=180)if(t>low&&t<high)critical.push(t||0);
 const checks=critical.map(a=>sample(kit,a));
 const bad=checks.find(q=>!q.closed);
 if(bad)return {...bad,checked:checks};
 const minimum=checks.reduce((a,b)=>b.angle<a.angle?b:a);
 return {...minimum,checked:checks};
}
