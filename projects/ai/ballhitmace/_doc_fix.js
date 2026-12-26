/* 一次性校正：bilud.md 与代码实际取值对齐 */
'use strict';
const fs = require('fs');
const p = process.argv[2];
let s = fs.readFileSync(p, 'utf8');
let n = 0;
function apply(old, next, tag) {
  const c = s.split(old).length - 1;
  if (c !== 1) { console.error('FAIL ' + tag + ' match=' + c); process.exit(2); }
  s = s.replace(old, next);
  n++;
  console.log('OK ' + tag);
}

apply(
`- 参赛球数：2 / 3 / 4 个球同场，也可选「自定义」手填数量（上限 8，防止卡顿）；勾选同赛道队伍可让多个球共用一条赛道协作对战。`,
`- 参赛球数：2 / 3 / 4 个球同场，也可选「自定义」手填数量（2 到 10，防止卡顿）。
- 所属队伍：每个球可指定队伍，同队球共用一条赛道协作推进，先抵达终点的队伍全队获胜；都不选则为一球一轨的自由竞速。`,
'ballcount');

fs.writeFileSync(p, s, 'utf8');
console.log('done, applied ' + n);
