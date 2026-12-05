import {names,sides} from './stock.mjs';
const channels=[38,49,55];
export const frameSize=5;

export function oldFrame(heights,edgeTotals){
  const pixels=new Uint8ClampedArray(frameSize*frameSize*4);
  const paint=(x,y,color)=>pixels.set([...color,255],(y*frameSize+x)*4);
  for(let index=0;index<frameSize*frameSize;index++) paint(index%frameSize,Math.floor(index/frameSize),channels);
  heights.forEach((height,index)=>paint(index%3+1,Math.floor(index/3)+1,[86+height*12,136+height*7,124]));
  const ports=[[2,0],[4,2],[2,4],[0,2]];
  edgeTotals.forEach((count,index)=>paint(...ports[index],[152+count*15,88+count*11,63]));
  return pixels;
}

export function readingsCsv(state){
  const header=['beat','cells',...sides.map(side=>`exit_${side.toLowerCase()}`),'load',...names.map(name=>name.toLowerCase())];
  const rows=state.beats.map(({picks,emitted,load,heights},index)=>
    [index+1,picks.map(pick=>names[pick]).join(''),...emitted,load,...heights]);
  return [header,...rows].map(row=>row.join(',')).join('\n')+'\n';
}
