export function distance(a,b) {
  const x=Array.from(a), y=Array.from(b), d=Array.from({length:x.length+1},(_,i)=>Array.from({length:y.length+1},(_,j)=>i===0?j:j===0?i:0));
  for(let i=1;i<=x.length;i++) for(let j=1;j<=y.length;j++) {
    d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(x[i-1]!==y[j-1]));
    if(i>1&&j>1&&x[i-1]===y[j-2]&&x[i-2]===y[j-1]) d[i][j]=Math.min(d[i][j],d[i-2][j-2]+1);
  }
  return d[x.length][y.length];
}
export function suggest(model,query) {
  let changed=false;
  const corrected=query.replace(/[\p{L}\p{N}]+/gu,raw=>{
    const t=raw.toLowerCase();
    if(/^(AND|NOT|OR|XOR|XNOR|NAND|NOR)$/.test(raw)||Object.hasOwn(model.index,t)||t.length<3||t.length>40) return raw;
    const limit=t.length>=6?2:1;
    const options=model.terms.filter(v=>Math.abs(v.length-t.length)<=limit).map(v=>[v,distance(t,v)]).filter(v=>v[1]<=limit).sort((a,b)=>a[1]-b[1]||model.df[b[0]]-model.df[a[0]]||a[0].localeCompare(b[0]));
    if(!options.length) return raw; changed=true; return options[0][0];
  });
  return changed?corrected:null;
}
