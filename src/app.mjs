import {wrap} from './closure.mjs';
import {position} from './assembly.mjs';
import {interval,sample} from './transfer.mjs';
import {mount,read,turn} from './bench.mjs';
import {compare,height,plate,width} from './plates.mjs';
import {csv,open,save} from './archive.mjs';
import {initOrders} from './orderApp.mjs';
const $=id=>document.getElementById(id);
const fmt=(x,n=3)=>((Math.round(x*10**n)/10**n)||0).toFixed(n);
let current=mount('working','open',105),kept=[];
const selected=()=>$('record').value==='live'?current:kept[Number($('record').value)];
function element(tag,text){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;}
function note(id,text,bad=false){$(id).textContent=text;$(id).dataset.error=bad;}
function action(fn,msg){try{fn();render();note('message',msg);}catch(e){note('message',e.message,true);}}
function view({a,b,c}){
 const canvas=$('machine'),g=canvas.getContext('2d');
 const to=([x,y])=>[209+67*x,259-67*y];
 const o=to([0,0]),a1=to(a),b1=to(b),c1=to(c);
 g.fillStyle='#16343f';g.fillRect(0,0,canvas.width,canvas.height);g.strokeStyle='#2e515e';g.lineWidth=1;
 g.beginPath();for(let x=8;x<canvas.width;x+=67){g.moveTo(x,0);g.lineTo(x,500);}for(let y=58;y<500;y+=67){g.moveTo(0,y);g.lineTo(800,y);}g.stroke();
 const bar=(first,last,color)=>{g.strokeStyle=color;g.lineWidth=12;g.lineCap='round';g.beginPath();g.moveTo(...first);g.lineTo(...last);g.stroke();};
 bar(o,c1,'#66808b');bar(o,a1,'#e8ad71');bar(a1,b1,'#71c6b4');bar(b1,c1,'#9aabee');
 for(const [label,[x,y],labelX,labelY] of [['O',o,-12,33],['A',a1,-16,-12],['B',b1,13,-12],['C',c1,11,31]]){
  g.fillStyle='#e8eff0';g.beginPath();g.arc(x,y,8,0,2*Math.PI);g.fill();g.font='20px system-ui';g.fillText(label,x+labelX,y+labelY);
 }
}
function render(){
 const status=read(current),{last,weakest,travelled}=status;
 view(last);note('joint',`Joint B · x ${fmt(last.b[0])} · y ${fmt(last.b[1])}`);
 const actual=sample(current.kit,last.theta);
 const metrics={'Assembly':last.side,'Actual input':`${last.theta}°`,'Position in revolution':`${wrap(last.theta)}°`,'Crank travelled':`${travelled}°`,'Current transmission angle':`${fmt(actual.angle)}°`,'Lowest along shift':`${fmt(weakest.angle)}° @ ${weakest.theta}°`};
 $('measure').replaceChildren(...Object.entries(metrics).flatMap(([name,value])=>[element('dt',name),element('dd',value)]));
 $('rows').replaceChildren(...current.angles.map((theta,i)=>{const row=element('tr'),p=position(current.kit,theta,current.side),s=sample(current.kit,theta);row.append(...[i,`${theta}°`,...p.b.map(n=>fmt(n)),`${fmt(s.angle)}°`,i===0?'—':`${fmt(interval(current.kit,current.angles[i-1],theta).angle)}°`].map(v=>element('td',v)));return row;}));
 const original=$('record').value;
 $('record').replaceChildren(new Option('Current shift','live'),...kept.map((s,i)=>new Option(`${i+1} · ${s.side} · ${s.angles.at(-1)}°`,String(i))));
 if([...$('record').options].some(o=>o.value===original))$('record').value=original;
}
function native(){const c=element('canvas');c.width=width;c.height=height;return c;}
function send(name,data,type){const a=element('a'),url=URL.createObjectURL(new Blob([data],{type}));a.href=url;a.download=`link-swing-${name}`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);}
function loadFile(id,fn){$(id).onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{await fn(f);}catch(error){note('audit',error.message,true);}};}
$('mount').onclick=()=>action(()=>{current=mount($('kit').value,$('side').value,$('origin').valueAsNumber);$('record').value='live';},'Fixed rods fitted.');
$('back').onclick=()=>action(()=>{current=turn(current,-1);},'Cranked back one actual detent.');
$('forward').onclick=()=>action(()=>{current=turn(current,1);},'Cranked forward one actual detent.');
$('keep').onclick=()=>action(()=>{if(kept.length===32)throw new RangeError('Keep up to 32 shift records.');kept.push(current);},'Original record kept.');
for(const role of ['joints','drive'])$(role).onclick=()=>{const c=native();c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(plate(selected(),role)),width,height),0,0);c.toBlob(b=>send(`${role}.png`,b,'image/png'),'image/png');};
$('csv').onclick=()=>send('detents.csv',csv(selected()),'text/csv');
$('save').onclick=()=>send('shift.json',save(current,kept),'application/json');
$('record').onchange=()=>note('audit','');$('role').onchange=()=>note('audit','');
loadFile('open',async f=>{({current,kept}=open(await f.text()));$('kit').value=current.kit;$('side').value=current.side;$('origin').value=current.initial;$('record').value='live';render();note('audit','Original Link Swing shift reopened.');});
loadFile('file',async f=>{
 const image=await createImageBitmap(f);
 try{if(image.width!==width||image.height!==height)throw new RangeError('Use a native 24 × 8 plate.');const ctx=native().getContext('2d');ctx.drawImage(image,0,0);const result=compare(selected(),$('role').value,ctx.getImageData(0,0,width,height).data);note('audit',result,result.includes('disagrees'));}finally{image.close();}
});
render();
initOrders();
