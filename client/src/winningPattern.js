export const getWinningCells = (card, markedNumbers, pattern) => {
  let candidates = [];
  if(pattern==='four-corners') candidates=[[[0,0],[0,4],[4,0],[4,4]]];
  else if(pattern==='blackout') candidates=[Array.from({length:25},(_,i)=>[Math.floor(i/5),i%5])];
  else if(pattern==='cross') candidates=[[...Array.from({length:5},(_,i)=>[2,i]),...Array.from({length:5},(_,i)=>[i,2])]];
  else if(pattern==='x') candidates=[[...Array.from({length:5},(_,i)=>[i,i]),...Array.from({length:5},(_,i)=>[i,4-i])]];
  else if(pattern==='postage-stamp') candidates=[[[0,0],[0,1],[1,0],[1,1]]];
  else if(pattern==='frame') candidates=[Array.from({length:25},(_,i)=>[Math.floor(i/5),i%5]).filter(([r,c])=>r===0||r===4||c===0||c===4)];
  else if(pattern==='straight') {
    for(let i=0;i<5;i++){
      candidates.push(Array.from({length:5},(_,j)=>[i,j]));
      candidates.push(Array.from({length:5},(_,j)=>[j,i]));
    }
    candidates.push(Array.from({length:5},(_,i)=>[i,i]),Array.from({length:5},(_,i)=>[i,4-i]));
  }
  const marked = new Set(markedNumbers);
  const isMarked = ([r,c]) => card[r][c]==='FREE'||marked.has(card[r][c]);
  return candidates.find(candidate=>candidate.every(isMarked))||[];
};
