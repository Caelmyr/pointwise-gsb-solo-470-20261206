import {mount,advance} from './press.mjs';
const version='grain-fall-v1';

export function save(state){
  return JSON.stringify({version,tray:state.id,beats:state.beats.map(beat=>beat.picks)},null,2)+'\n';
}

export function reopen(text){
  const file=JSON.parse(text);
  if(file?.version!==version || typeof file.tray!=='string' || !Array.isArray(file.beats) || file.beats.length>80){
    throw new RangeError('Open an intact Grain Fall file.');
  }
  return file.beats.reduce(advance,mount(file.tray));
}
