import {names,sides} from './stock.mjs';
import {mount,advance,snapshot} from './press.mjs';
import {oldFrame,frameSize,readingsCsv} from './records.mjs';
import {save,reopen} from './archive.mjs';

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
    status('Run opened.');
    render();
  }catch{
    status('Could not open this run.');
  }finally{
    input.value='';
  }
});
render();
