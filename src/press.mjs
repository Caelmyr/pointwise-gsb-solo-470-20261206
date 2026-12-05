import {mountGrains} from './stock.mjs';
import {readyCells,topple} from './fall.mjs';

export function mount(id){
  return {id,heights:mountGrains(id),edgeTotals:[0,0,0,0],peak:0,beats:[]};
}

export function advance(state,picks){
  const {heights,emitted}=topple(state.heights,picks);
  const load=emitted.reduce((sum,count)=>sum+count,0);
  const ordered=[...picks].sort((a,b)=>a-b);
  return {id:state.id,heights,edgeTotals:state.edgeTotals.map((count,index)=>count+emitted[index]),
    peak:Math.max(state.peak,load),beats:[...state.beats,{picks:ordered,emitted,heights,load}]};
}

export function snapshot(state){
  return {...state,ready:readyCells(state.heights)};
}
