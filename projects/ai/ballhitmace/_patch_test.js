/* 一次性补丁：修正 _smoke_test.js 中两处浮点精度导致的断言缺陷 */
'use strict';
const fs = require('fs');
const p = process.argv[2];
let s = fs.readFileSync(p, 'utf8');

const OLD1 = `    const ball = w.balls[0];
    ball.breaks = breaks;
    const brick = w.bricks.find((b) => b.track === 0 && b.active);
    brick.maxHp = 1e24;
    brick.hp = brick.maxHp; /* 保证打不碎，只看单次伤害（量级需可分辨，过大会被浮点精度吞掉） */
    const b4 = brick.hp;
    w.hitBrick(ball, brick);
    const loss = b4 - brick.hp;
    /* 过杀时 hp 会被归零，此时以 ball.damageDealt 为准 */
    return loss >= brick.maxHp ? ball.damageDealt : loss;
  }`;

const NEW1 = `    const ball = w.balls[0];
    ball.breaks = breaks;
    const brick = w.bricks.find((b) => b.track === 0 && b.active);
    /* 1e24 量级下血量差会被浮点精度量化（该量级最小间隔约 1.3 亿），
       因此直接捕获结算入口收到的伤害值，而不是从 hp 反推 */
    brick.maxHp = 1e24;
    brick.hp = brick.maxHp;
    let dealt = 0;
    const orig = w.damageBrick.bind(w);
    w.damageBrick = function (b, dmg, bl, showText, crit) {
      if (b === brick) dealt += dmg;
      return orig(b, dmg, bl, showText, crit);
    };
    w.hitBrick(ball, brick);
    return dealt;
  }`;

const OLD2 = `  const tgt = w6.bricks.find((b) => b.track === 0 && b.active);
  tgt.hp = tgt.maxHp;
  tgt.frozen = 5;`;

const NEW2 = `  const tgt = w6.bricks.find((b) => b.track === 0 && b.active);
  tgt.maxHp = 1e9; /* 砖块原本只有百余血，500 伤害会直接打碎并被归零截断，读不到真实伤害 */
  tgt.hp = tgt.maxHp;
  tgt.frozen = 5;`;

function apply(old, next, tag) {
  const n = s.split(old).length - 1;
  if (n !== 1) { console.error(tag + ' match count = ' + n); process.exit(2); }
  s = s.replace(old, next);
  console.log(tag + ' OK');
}
apply(OLD1, NEW1, 'hitDamage');
apply(OLD2, NEW2, 'skull');
fs.writeFileSync(p, s, 'utf8');
console.log('written');
