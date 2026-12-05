import {wrap} from './closure.mjs';
import {crank,openOrder,progress,reproduceNarrowGap,reproduceToggleZero,selectRoute} from './orders.mjs';
import {compareOrderPlate,decodeHeader,height as sheetHeight,orderPlate,verifyOrderPair,width} from './plates.mjs';
import {openOrderFile,orderCsv,saveOrder,signOrder} from './orderArchive.mjs';

const $=id=>document.getElementById(id);
const fmt=(x,n=3)=>((Math.round(x*10**n)/10**n)||0).toFixed(n);
function element(tag,text){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;}
function note(text,bad=false){const el=$('orderAudit');el.textContent=text;el.dataset.error=bad;}
function run(fn,ok){try{const r=fn();renderOrder();if(ok)note(ok);return r;}catch(e){note(e.message,true);}}

let order=null;
const native=()=>{const c=element('canvas');c.width=width;c.height=sheetHeight;return c;};
function send(name,data,type){const a=element('a'),url=URL.createObjectURL(new Blob([data],{type}));a.href=url;a.download=`link-swing-${name}`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);}
function loadFile(id,fn){$(id).onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{await fn(f);}catch(error){note(error.message,true);}};}

function renderPolicy(){
 const d=selectRoute();
 const row=c=>`${c.arc}: ${c.travelled}° total, weakest ${fmt(c.weakest.angle)}° @ ${c.weakest.theta}°`;
 $('orderPolicy').textContent=`Policy — ${d.policy.rule}. Chosen: ${row(d.chosen)}. Other real route: ${d.candidates.find(c=>c!==d.chosen)&&row(d.candidates.find(c=>c.arc!==d.chosen.arc))}. Floor ${d.chosen.segments.length&&28}° checked on every real segment.`;
}

function renderOrder(){
 if(!order){$('orderMeasure').replaceChildren(element('dt','No open order'),element('dd',''));return;}
 const p=progress(order),h=decodeHeader(orderPlate(order,'joints'));
 const metrics={
  'Shift / edition':`${order.shift} / ${order.edition}`,'Selected arc':`${order.arc} (${order.sign>0?'+':'−'}15° detents)`,
  'Progress':`${p.done} / ${p.planned} detents, ${p.remaining} left`,'Actual input':`${p.current}° (physical ${wrap(p.current)}°)`,
  'Travelled':`${p.travelled}°`,'Real weakest so far':`${fmt(p.weakest.angle)}° @ ${p.weakest.theta}°`,
  'Planned weakest':`${fmt(order.weakestPlanned.angle)}° @ ${order.weakestPlanned.theta}°`,'Status':p.complete?(order.signed?'signed':'ready to sign'):'in progress',
  'Header':`shift ${h.shift}, ed ${h.edition}, arc ${h.arcSign}, ${h.start}°→${h.target}°, floor ${h.floor}°`,
 };
 $('orderMeasure').replaceChildren(...Object.entries(metrics).flatMap(([k,v])=>[element('dt',k),element('dd',v)]));
}

export function initOrders(){
 renderPolicy();
 $('openOrderBtn').onclick=()=>run(()=>{
  const shift=$('shiftNo').value.trim()||'unassigned';
  order=openOrder('working','open',shift);
 },'Work order opened on the selected real arc.');
 $('orderFwd').onclick=()=>run(()=>{if(!order)throw new RangeError('Open a work order first.');order=crank(order,order.sign);},'Cranked one genuine 15-degree detent along the selected arc.');
 $('orderBack').onclick=()=>run(()=>{if(!order)throw new RangeError('Open a work order first.');order=crank(order,-order.sign);});
 for(const [id,role] of [['orderJoints','joints'],['orderDrive','drive']])$(id).onclick=()=>run(()=>{
  if(!order)throw new RangeError('Open a work order first.');
  const c=native();c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(orderPlate(order,role)),width,sheetHeight),0,0);
  c.toBlob(b=>send(`order-${role}.png`,b,'image/png'),'image/png');
 },'Order original PNG written.');
 $('orderCsv').onclick=()=>run(()=>{if(!order)throw new RangeError('Open a work order first.');send('order-detents.csv',orderCsv(order),'text/csv');},'Order CSV written.');
 $('orderSave').onclick=()=>run(()=>{if(!order)throw new RangeError('Open a work order first.');send('order-shift.json',saveOrder(order),'application/json');},'Order shift JSON written.');
 loadFile('orderOpen',async f=>{order=openOrderFile(await f.text());renderOrder();note('Original order shift reopened and replayed from its ledger.');});
 $('reproZero').onclick=()=>run(()=>{const z=reproduceToggleZero();note(`Toggle 4.00 reproduced: closed zero transmission ${z.zero.angle}° at ${z.zero.theta}° (opaque alpha-255 original).`);return z;});
 $('reproGap').onclick=()=>run(()=>{const g=reproduceNarrowGap();note(`Narrow 3.75 reproduced: endpoints close, detent ${g.refusal.from}°→${g.refusal.to}° has no closure (separate from the true zero).`);return g;});
 $('signOrder').onclick=()=>{
  if(!order)return note('Open a work order first.',true);
  const joints=orderPlate(order,'joints'),drivePlate=orderPlate(order,'drive');
  try{
   const pair=verifyOrderPair(order,joints,drivePlate);
   const r=signOrder(order,{joints,drive:drivePlate});
   note(r.status==='signed'?`Signed shift ${r.shift} ed ${r.edition} on the ${r.arc} arc; finish B (${fmt(r.finish[0])}, ${fmt(r.finish[1])}).`:`Pending: ${r.reason}`,r.status!=='signed');
   if(r.status==='signed')order={...order,signed:true};
   renderOrder();
  }catch(e){note(e.message,true);}
 };
 // A received original is audited alone against the live order identity and
 // mechanics; a same-end foreign-arc or older-edition plate is rejected here.
 loadFile('orderPng',async f=>{
  if(!order)return note('Open a work order before auditing a plate.',true);
  const image=await createImageBitmap(f);
  try{
   if(image.width!==width||image.height!==sheetHeight)throw new RangeError('Use a native 24 × 8 plate.');
   const c=native();c.getContext('2d').drawImage(image,0,0);
   const data=c.getContext('2d').getImageData(0,0,width,sheetHeight).data;
   const result=compareOrderPlate(order,$('orderRole').value,data);
   note(result,result.includes('disagrees'));
  }finally{image.close();}
 });
 renderOrder();
}
