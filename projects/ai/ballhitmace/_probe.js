/* 临时探针：检查超高血量下球为何仍能到达终点 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const sandbox = { console, performance: { now: () => Date.now() } };
sandbox.window = sandbox; sandbox.globalThis = sandbox;
vm.createContext(sandbox);
const load = (rel) => vm.runInContext(fs.readFileSync(path.join(__dirname, rel), 'utf8'), sandbox, { filename: rel });
vm.runInContext(`window.BALL_REGISTRY=[];window.PluginManager={balls:[],errors:[],registerBall(d){this.balls.push(d)},get(id){return this.balls.find(b=>b.id===id)||null}};`, sandbox);
load('js/utils.js'); load('js/physics.js'); load('js/sound.js'); load('js/world.js');

const cfg = JSON.parse(JSON.stringify(sandbox.BHM.World.DEFAULT_CFG));
cfg.totalHp = 1e12;
const entries = [
  { plugin: null, cfg: { name: 'A', dmg: 24, speed: 300, radius: 14, angle: -90, color: '#f00', hp: 120, crit: 0 } },
  { plugin: null, cfg: { name: 'B', dmg: 24, speed: 300, radius: 14, angle: -90, color: '#00f', hp: 120, crit: 0 } },
];
const w = new sandbox.BHM.World(cfg, entries);
console.log('trackCount=', w.trackCount, 'finishY=', w.finishY, 'height=', w.height, 'fieldTop=', w.fieldTop);
console.log('砖块数=', w.bricks.length, '单层单块血量=', w.bricks[0].maxHp);
console.log('球初始位置:', w.balls.map((b) => ({ n: b.name, x: b.x.toFixed(1), y: b.y.toFixed(1), vy: b.vy.toFixed(1) })));

let f = 0;
let last = null;
while (w.state !== 'finished' && f < 60 * 60) {
  w.step(1 / 60);
  const a = w.balls[0];
  const key = Math.floor(a.y / 50);
  if (key !== last) {
    last = key;
    const alive = w.bricks.filter((b) => b.active && b.track === 0).length;
    console.log('t=' + w.time.toFixed(2) + ' A.y=' + a.y.toFixed(1) + ' A.vy=' + a.vy.toFixed(1) + ' 剩余砖块(0道)=' + alive + ' A.hp=' + a.hp.toFixed(1));
  }
  f++;
}
console.log('结束:', w.state, '胜者:', w.winner && w.winner.name, '原因:', w.finishReason, 't=', w.time.toFixed(2));
