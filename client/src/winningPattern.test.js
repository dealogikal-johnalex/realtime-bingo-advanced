import assert from 'node:assert/strict';
import test from 'node:test';
import { getWinningCells } from './winningPattern.js';

const card = [
  [1,16,31,46,61],
  [2,17,32,47,62],
  [3,18,'FREE',48,63],
  [4,19,34,49,64],
  [5,20,35,50,65]
];
const cells=(...positions)=>positions;
const allCells=Array.from({length:25},(_,i)=>[Math.floor(i/5),i%5]);
const markedFor=positions=>positions.map(([r,c])=>card[r][c]).filter(value=>value!=='FREE');

test('finds the completed straight line and its diagonals',()=>{
  const row=cells([0,0],[0,1],[0,2],[0,3],[0,4]);
  assert.deepEqual(getWinningCells(card,markedFor(row),'straight'),row);

  const diagonal=cells([0,0],[1,1],[2,2],[3,3],[4,4]);
  assert.deepEqual(getWinningCells(card,markedFor(diagonal),'straight'),diagonal);
});

test('finds the active cells for each fixed winning pattern',()=>{
  const cases=[
    ['four-corners',cells([0,0],[0,4],[4,0],[4,4])],
    ['blackout',allCells],
    ['cross',cells([2,0],[2,1],[2,2],[2,3],[2,4],[0,2],[1,2],[2,2],[3,2],[4,2])],
    ['x',cells([0,0],[1,1],[2,2],[3,3],[4,4],[0,4],[1,3],[2,2],[3,1],[4,0])],
    ['postage-stamp',cells([0,0],[0,1],[1,0],[1,1])],
    ['frame',allCells.filter(([r,c])=>r===0||r===4||c===0||c===4)]
  ];

  for(const [pattern,expected] of cases){
    assert.deepEqual(getWinningCells(card,markedFor(expected),pattern),expected,pattern);
  }
});

test('does not highlight an incomplete pattern or an unknown pattern',()=>{
  const corners=cells([0,0],[0,4],[4,0]);
  assert.deepEqual(getWinningCells(card,markedFor(corners),'four-corners'),[]);
  assert.deepEqual(getWinningCells(card,markedFor(allCells),'unknown'),[]);
});
