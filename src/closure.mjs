const TAU=Math.PI/180;
export const ground=5,input=2,output=3;
export const rods=Object.freeze({working:4.25,toggle:4,narrow:3.75});
export const wrap=theta=>((theta%360)+360)%360;
export function length(kit){
 if(!Object.hasOwn(rods,kit))throw new RangeError('Fit a named set of connecting rods.');
 return rods[kit];
}
export function inputPin(theta){const t=wrap(theta)*TAU;return [input*Math.cos(t),input*Math.sin(t)];}
export function reach(theta){return Math.hypot(ground-inputPin(theta)[0],inputPin(theta)[1]);}
export function intersect(kit,theta){
 const b=length(kit),a=inputPin(theta),dx=ground-a[0],dy=-a[1],d=Math.hypot(dx,dy);
 if(d>b+output+1e-10||d<Math.abs(b-output)-1e-10)return null;
 const foot=(b*b-output*output+d*d)/(2*d),lift=Math.sqrt(Math.max(0,b*b-foot*foot));
 return {a,c:[ground,0],d,lift,base:[a[0]+foot*dx/d,a[1]+foot*dy/d],normal:[-dy/d,dx/d]};
}
