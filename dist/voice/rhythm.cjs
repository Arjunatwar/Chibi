'use strict';
function createRhythm(){
  const beats=[];
  let last=0, activeUntil=0;
  return {
    sample(audio,now) {
      if (!audio.active || !audio.beat || audio.bass<.07 || now-last<210) return;
      if (last && now-last>1600) beats.length=0;
      last=now;
      beats.push(now);
      if(beats.length>11)beats.shift();
      if(beats.length<6)return;
      const intervals=beats.slice(1).map((b,i)=>b-beats[i]).sort((a,b)=>a-b);
      const median=intervals[Math.floor(intervals.length/2)];
      const onBeat=intervals.filter(t=>Math.min(Math.abs(t-median),Math.abs(t-2*median),Math.abs(t*2-median))<median*.18);
      if(onBeat.length>=intervals.length*.72)activeUntil=now+3400;
    },
    musical:now=>now<activeUntil,
    lastBeat:()=>last
  };
}
module.exports={createRhythm};
