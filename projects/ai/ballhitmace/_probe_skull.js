/* 探针：天降冰伤害为何只有 160 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const sandbox = { console, Math, JSON, performance: { now: () => Date.now() }, setTimeout, clearTimeout,
  document: { createElement: () => ({ getContext: () => null, style: {} }), addEventListener: () => {}, getElementById: () => null, body: { appendChild: () => {} } },
  window: {}, localStorage: { getItem: () => null, setItem: () => {} }, Audio: function () { return { play() {}, pause() {} }; }, Image: function () {},
  requestAnimationFrame: () => 0, cancelAnimationFrame: () => {}, addEventListener: () => {}, location: { href: '' } };
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

function run(rel) {
  const code = fs.readFileSync(path.join(__dirname, rel), 'utf8');
  vm.runInContext(code + '\n; //# sourceURL=' + rel, sandbox, { filename: rel });
}
['js/utils.js', 'js/sound.js', 'js/physics.js', 'js/camera.js', 'js/world.js'].forEach(run);

const cfg = {
  trackCount: 2, trackW: 170, trackGap: 46, laneTopY: 40, spawnTop: 90, firstLayerGap: 0.18,
  bricksPerLayer: 1, totalHp: 1600, hpGrowth: 1.12, layers: 14,
  lineupTime: 0, countdown: 0, introTime: 0, endWait: 0,
  gravity: 420, elasticity: 1, maxSpeed: 900, vectorScale: 9, spawnGap: 60,
  rules: { combo: false, crit: false, ballDamage: false, contactDmg: 0, powerups: false, movingBricks: false, shrinkOnHit: false, respawn: false },
};
const entries = [
  { plugin: null, cfg: { name: 'A', dmg: 30, speed: 300, radius: 14, angle: 90, color: '#f00', hp: 1e9, crit: 0 } },
  { plugin: null, cfg: { name: 'B', dmg: 30, speed: 300, radius: 14, angle: 90, color: '#00f', hp: 1e9, crit: 0 } },
];
const w = new sandbox.BHM.World(cfg, entries);
w.state = 'running';
const tgt = w.bricks.find((b) => b.track === 0 && b.active);
console.log('tgt', { x: tgt.x, y: tgt.y, w: tgt.w, h: tgt.h, hp: tgt.hp, maxHp: tgt.maxHp, frozen: tgt.frozen });
tgt.frozen = 5;
const hp6 = tgt.hp;
w.balls.forEach((b) => (b.active = false));
w.balls[0].active = true;
w.balls[0].x = -9999;
w.spawnSkull(tgt.x + tgt.w / 2, 0, 500);
console.log('skull0', JSON.stringify(w.skulls[0]));
let iter = 0;
for (let i = 0; i < 60 * 6 && w.skulls.length && tgt.active; i++) { w.updateSkulls(1 / 60); iter = i; }
console.log('after', { iter, loss: hp6 - tgt.hp, frozen: tgt.frozen, skulls: w.skulls.length, active: tgt.active });
const hits = w.bricks.filter((b) => b.track === 0).map((b) => Math.round(b.maxHp - b.hp)).filter((v) => v > 0);
console.log('track0 damages', hits);
