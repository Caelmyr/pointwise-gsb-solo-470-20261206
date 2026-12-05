import {mount,step,turn} from './bench.mjs';
import {position} from './assembly.mjs';
import {sample} from './transfer.mjs';
const version='link-swing@1';
function replay(record){
 if(!Array.isArray(record?.angles)||record.angles.length<1||record.angles.length>241||record.angles[0]!==record.initial)throw new RangeError('The actual angle ledger is invalid.');
 return record.angles.slice(1).reduce((s,target)=>turn(s,(target-s.angles.at(-1))/step),mount(record.kit,record.side,record.initial));
}
export const save=(current,kept)=>JSON.stringify({version,current,kept},null,2)+'\n';
export function open(data){
 const p=JSON.parse(data);
 if(p?.version!==version||!Array.isArray(p.kept)||p.kept.length>32)throw new RangeError('Open an original Link Swing shift.');
 return {current:replay(p.current),kept:p.kept.map(replay)};
}
export const csv=s=>['step,degree,assembly,ax,ay,bx,by,cx,cy,signed_height,transfer_angle',...s.angles.map((a,i)=>{
 const p=position(s.kit,a,s.side);
 return [i,a,p.side,...p.a,...p.b,...p.c,p.height,sample(s.kit,a).angle].join(',');
})].join('\n')+'\n';
