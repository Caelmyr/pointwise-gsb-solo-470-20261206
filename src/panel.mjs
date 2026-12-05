import {names,sides} from './stock.mjs';
import {mount,advance,snapshot} from './press.mjs';
import {oldFrame,frameSize,readingsCsv} from './records.mjs';
import {save,reopen} from './archive.mjs';
import {initShift} from './shift.mjs';

const byId=id=>document.getElementById(id);
const pending=new Set();
let state=mount('kite');

function status(message){byId('status').textContent=message;}

function render(){
  const run=snapshot(state);
  const ready=new Set(run.ready);
  byId('stock').value=run.id;
  for(const [index,count] of run.heights.entries()){
    const cell=byId(`cell-${names[index]}`);
    cell.disabled=!ready.has(index);
    cell.dataset.count=count;
    cell.setAttribute('aria-pressed',String(pending.has(index)));
    cell.querySelector('strong').textContent=count;
  }
  sides.forEach((side,index)=>{byId(side.toLowerCase()).value=run.edgeTotals[index];});
  byId('beats').textContent=run.beats.length;
  byId('peak').textContent=run.peak;
  byId('left').textContent=run.heights.reduce((sum,count)=>sum+count,0);
  byId('selection').textContent=ready.size?`${ready.size} ready · ${pending.size} selected`:'Tray stable';
  byId('apply').disabled=!pending.size;
  byId('all').disabled=!ready.size;
  byId('log').replaceChildren(...run.beats.map(({picks,emitted,load},index)=>{
    const row=document.createElement('tr');
    for(const value of [index+1,picks.map(pick=>names[pick]).join(''),...emitted,load]) row.insertCell().textContent=value;
    return row;
  }));
}

function fire(picks){
  state=advance(state,picks);
  pending.clear();
  status('');
  render();
}

// Guided reproduction of a solver-provided Kite plan. Every guided beat goes
// through the same fire() -> advance() -> topple() path as manual play, so the
// real eligibility checks and beat records apply; free selection stays live.
const guideBar=byId('guide-bar');
const guideText=byId('guide-text');
let guide=null;

function updateGuideUi(){
  if(!guide){guideBar.hidden=true;return;}
  guideBar.hidden=false;
  const next=guide.picks[guide.cursor];
  guideText.textContent=`${guide.title} · 进度 ${guide.cursor}/${guide.picks.length}`+
    (next?` · 下一拍实选 ${next.map(index=>names[index]).join('')}`:' · 方案已全部执行完，可用 CSV/PNG/存开档复核');
  byId('guide-next').disabled=!next;
  byId('guide-run').disabled=!next;
}

function guidePlan({title,picks}){
  state=mount('kite');
  pending.clear();
  guide={title,picks:picks.map(beat=>[...beat]),cursor:0};
  status(`引导复现已载入「${title}」：用主盘真控制逐拍执行；也可自由点选后 Fire selected，偏离后引导会在真规则处报错。`);
  render();
  updateGuideUi();
}

function guideStep(){
  if(!guide) return;
  const picks=guide.picks[guide.cursor];
  try{
    fire([...picks]);
    guide.cursor+=1;
    if(guide.cursor>=guide.picks.length){
      status(`引导方案 ${guide.picks.length} 拍已由真规则执行完毕；Beat CSV、Old frame PNG、Save/Open 均应与收料对照证据一致。`);
    }else{
      status(`引导第 ${guide.cursor} 拍完成（实选 ${picks.map(index=>names[index]).join('')}）；可继续下一拍，或自由改选。`);
    }
  }catch(error){
    status(`引导下一拍在当前真状态下不合法（可能已自由改选）：${error.message}`);
    guide=null;
  }
  updateGuideUi();
}

byId('guide-next').addEventListener('click',guideStep);
byId('guide-run').addEventListener('click',()=>{
  while(guide&&guide.cursor<guide.picks.length){
    guideStep();
    if(!guide) break;
  }
});
byId('guide-stop').addEventListener('click',()=>{
  guide=null;
  updateGuideUi();
  status('已取消引导；主盘状态保留，可继续自由操作。');
});

for(const [index,name] of names.entries()){
  const cell=document.createElement('button');
  cell.id=`cell-${name}`;
  cell.setAttribute('aria-label',`Cell ${name}`);
  const label=document.createElement('span');
  label.textContent=name;
  cell.append(label,document.createElement('strong'));
  cell.addEventListener('click',()=>{
    if(pending.has(index)) pending.delete(index);
    else pending.add(index);
    render();
  });
  byId('cells').append(cell);
}

function download(blob,extension){
  const link=document.createElement('a');
  const url=URL.createObjectURL(blob);
  link.href=url;
  link.download=`${state.id}-${state.beats.length}.${extension}`;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
}

byId('apply').addEventListener('click',()=>fire([...pending]));
byId('all').addEventListener('click',()=>fire(snapshot(state).ready));
byId('mount').addEventListener('click',()=>{
  state=mount(byId('stock').value);
  pending.clear();
  guide=null;
  updateGuideUi();
  status('');
  render();
});
byId('legacy').addEventListener('click',()=>{
  const canvas=byId('native');
  canvas.getContext('2d').putImageData(new ImageData(oldFrame(state.heights,state.edgeTotals),frameSize,frameSize),0,0);
  canvas.toBlob(blob=>download(blob,'png'),'image/png');
});
byId('csv').addEventListener('click',()=>download(new Blob([readingsCsv(state)],{type:'text/csv'}),'csv'));
byId('save').addEventListener('click',()=>download(new Blob([save(state)],{type:'application/json'}),'json'));
byId('open').addEventListener('change',async event=>{
  const input=event.currentTarget;
  try{
    const file=input.files[0];
    if(!file) return;
    state=reopen(await file.text());
    pending.clear();
    guide=null;
    updateGuideUi();
    status('Run opened.');
    render();
  }catch{
    status('Could not open this run.');
  }finally{
    input.value='';
  }
});
render();
initShift({guidePlan});
