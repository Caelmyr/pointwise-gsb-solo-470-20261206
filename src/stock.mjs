export const names=Object.freeze([..."ABCDEFGHI"]);
export const sides=Object.freeze(['N','E','S','W']);
const sheets={kite:[5,1,5,1,8,1,5,1,5],loam:[3,3,3,3,4,3,3,3,3]};

export function mountGrains(id){
  if(!Object.hasOwn(sheets,id)) throw new RangeError('Choose a stock tray.');
  return [...sheets[id]];
}

export function destinations(index){
  const row=Math.floor(index/3);
  const column=index%3;
  return [row>0?index-3:-1,column<2?index+1:-1,row<2?index+3:-1,column>0?index-1:-1];
}
