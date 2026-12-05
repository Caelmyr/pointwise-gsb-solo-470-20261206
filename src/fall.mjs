import {destinations} from './stock.mjs';
export const threshold=4;

export function readyCells(heights){
  return heights.flatMap((count,index)=>count>=threshold?[index]:[]);
}

export function topple(heights,picks){
  if(!Array.isArray(picks) || !picks.length || new Set(picks).size!==picks.length ||
      picks.some(index=>!Number.isInteger(index) || index<0 || index>=heights.length || heights[index]<threshold)){
    throw new RangeError('Select distinct cells holding at least four grains at the start of the beat.');
  }
  const next=[...heights];
  const emitted=[0,0,0,0];
  for(const index of picks){
    next[index]-=threshold;
    destinations(index).forEach((to,side)=>{
      if(to<0) emitted[side]++;
      else next[to]++;
    });
  }
  return {heights:next,emitted};
}
