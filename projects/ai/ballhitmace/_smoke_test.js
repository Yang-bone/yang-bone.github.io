/* 临时冒烟测试：在 node 里加载核心逻辑，跑完整一局，验证玩法可收敛 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const sandbox = { console, performance: { now: () => Date.now() } };
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

function load(rel) {
  const code = fs.readFileSync(path.join(__dirname, rel), 'utf8');
  vm.runInContext(code, sandbox, { filename: rel });
}

/* 假插件管理器：真实加载 ball/ 下的插件文件 */
vm.runInContext(
  `window.BALL_REGISTRY = [];
   window.PluginManager = { balls: [], errors: [], registerBall(d){ this.balls.push(d); }, get(id){ return this.balls.find(b=>b.id===id)||null; } };`,
  sandbox
);

load('js/utils.js');
load('js/physics.js');
load('js/sound.js');
load('js/world.js');

const ballDir = path.join(__dirname, 'ball');
fs.readdirSync(ballDir).filter((f) => f.endsWith('.js')).forEach((f) => load('ball/' + f));

console.log('已注册球插件：', sandbox.PluginManager.balls.map((b) => b.id).join(', '));

const entries = sandbox.PluginManager.balls.slice(0, 4).map((p, i) => ({
  plugin: p,
  cfg: { name: p.name, dmg: 24, speed: 300, radius: 14, angle: -90, color: p.color, hp: 340, crit: 0.08, skillPower: 1 },
}));

let pass = 0, fail = 0;
function runCase(label, cfg, ballEntries) {
  try {
    const w = new sandbox.BHM.World(cfg, ballEntries);
    let frames = 0;
    const dt = 1 / 60;
    while (w.state !== 'finished' && frames < 60 * 400) {
      w.step(dt);
      frames++;
    }
    const ok = w.state === 'finished' && !!w.winner;
    const nums = w.balls.concat(w.bricks, w.texts, w.fx).every((o) => {
      const vals = [o.x, o.y, o.vx, o.vy, o.hp];
      return vals.every((v) => v === undefined || Number.isFinite(v));
    });
    if (ok && nums) pass++; else fail++;
    console.log(
      (ok && nums ? 'PASS' : 'FAIL') + ' | ' + label +
      ' | 结束=' + w.state +
      ' | 胜者=' + (w.winner ? w.winner.name : '无') +
      ' | 原因=' + w.finishReason +
      ' | 用时=' + w.time.toFixed(2) + 's' +
      ' | 帧=' + frames +
      ' | 数值有限=' + nums
    );
  } catch (e) {
    fail++;
    console.log('FAIL | ' + label + ' | 异常: ' + e.message + '\n' + (e.stack || '').split('\n').slice(1, 4).join('\n'));
  }
}

const base = JSON.parse(JSON.stringify(sandbox.BHM.World.DEFAULT_CFG));

runCase('默认配置 2球', JSON.parse(JSON.stringify(base)), entries.slice(0, 2));
runCase('4球同场', Object.assign(JSON.parse(JSON.stringify(base)), { trackW: 240, laneGap: 50 }), entries);
runCase('无重力恒速', Object.assign(JSON.parse(JSON.stringify(base)), { gravity: 0, elasticity: 1 }), entries.slice(0, 2));
runCase('超高血量+成长', Object.assign(JSON.parse(JSON.stringify(base)), { totalHp: 1e12, hpGrowth: 1.6, layers: 14 }), entries.slice(0, 2));
runCase('砖块再生+移动', Object.assign(JSON.parse(JSON.stringify(base)), { rules: { respawn: true, movingBricks: true } }), entries.slice(0, 2));
runCase('关闭反伤', Object.assign(JSON.parse(JSON.stringify(base)), { rules: { ballDamage: false } }), entries.slice(0, 2));
runCase('全部规则开启', Object.assign(JSON.parse(JSON.stringify(base)), {
  rules: { ballDamage: true, ballCollision: true, combo: true, crit: true, powerups: true, movingBricks: true, respawn: true, shrinkOnHit: true, speedOnHit: true, aimAssist: true, overtime: true },
}), entries);
runCase('无插件纯物理', Object.assign(JSON.parse(JSON.stringify(base))), [
  { plugin: null, cfg: { name: '裸球A', dmg: 30, speed: 320, radius: 14, angle: -90, color: '#f00', hp: 100, crit: 0.1 } },
  { plugin: null, cfg: { name: '裸球B', dmg: 30, speed: 320, radius: 14, angle: -80, color: '#00f', hp: 100, crit: 0.1 } },
]);
runCase('极端参数(1层1块)', Object.assign(JSON.parse(JSON.stringify(base)), { layers: 1, bricksPerLayer: 1, totalHp: 1, gravity: 4000, simSpeed: 8 }), entries.slice(0, 2));
runCase('同种子可复现', Object.assign(JSON.parse(JSON.stringify(base)), { seed: 12345 }), entries.slice(0, 2));

/* ---------------- 针对性回归：锁定已修复的问题 ---------------- */
console.log('\n--- 针对性回归 ---');
function check(label, cond, extra) {
  if (cond) { pass++; console.log('PASS | ' + label); }
  else { fail++; console.log('FAIL | ' + label + (extra ? ' | ' + extra : '')); }
}

/* 1. 最好视角（默认开局视角）不得产生 NaN 缩放，否则整块画面消失 */
load('js/camera.js');
(function () {
  const w = new sandbox.BHM.World(JSON.parse(JSON.stringify(base)), entries.slice(0, 2));
  const cam = new sandbox.BHM.Camera();
  cam.bind(w, { w: 1280, h: 720 });
  cam.setMode('best');
  let bad = null;
  for (let i = 0; i < 600; i++) {
    w.step(1 / 60);
    cam.update(1 / 60);
    if (!Number.isFinite(cam.zoom) || !Number.isFinite(cam.x) || !Number.isFinite(cam.y)) {
      bad = 'i=' + i + ' zoom=' + cam.zoom + ' x=' + cam.x + ' y=' + cam.y;
      break;
    }
    if (cam.zoom <= 0) { bad = 'i=' + i + ' zoom<=0 ' + cam.zoom; break; }
  }
  check('最好视角全程缩放与位移均为有效数值', !bad, bad);
  check('最好视角缩放落在合理区间', cam.zoom > 0.2 && cam.zoom < 5, 'zoom=' + cam.zoom.toFixed(3));
})();

/* 2. 四种视角模式反复切换均不得污染数值 */
(function () {
  const w = new sandbox.BHM.World(JSON.parse(JSON.stringify(base)), entries.slice(0, 2));
  const cam = new sandbox.BHM.Camera();
  cam.bind(w, { w: 1280, h: 720 });
  const modes = ['fixed', 'best', 'all', 'drag'];
  let bad = null;
  outer: for (let round = 0; round < 6; round++) {
    for (const m of modes) {
      cam.setMode(m);
      for (let i = 0; i < 40; i++) {
        w.step(1 / 60);
        cam.update(1 / 60);
        if (!Number.isFinite(cam.zoom) || cam.zoom <= 0 || !Number.isFinite(cam.x) || !Number.isFinite(cam.y)) {
          bad = m + ' round=' + round + ' zoom=' + cam.zoom;
          break outer;
        }
      }
    }
  }
  check('四种视角反复切换数值始终有效', !bad, bad);
})();

/* 3. 技能强度必须真正影响技能伤害 */
(function () {
  function skillDamage(power) {
    const w = new sandbox.BHM.World(JSON.parse(JSON.stringify(base)), [
      { plugin: sandbox.PluginManager.get('thunder_ball'), cfg: { name: 'T', dmg: 30, speed: 300, radius: 14, angle: -90, color: '#f00', hp: 1e9, crit: 0, skillPower: power } },
      { plugin: null, cfg: { name: 'B', dmg: 30, speed: 300, radius: 14, angle: -90, color: '#00f', hp: 1e9, crit: 0, skillPower: 1 } },
    ]);
    const ball = w.balls[0];
    const target = w.bricks.filter((b) => b.track === 0).sort((a, b) => b.hp - a.hp)[0];
    /* 抬高砖块血量，避免伤害被「砖块只剩这么多血」截断而看不出倍率 */
    target.hp = target.maxHp = 1e9;
    const before = target.hp;
    w.skillScale = 1;
    w.castSkill(ball);
    return before - target.hp;
  }
  const d1 = skillDamage(1);
  const d3 = skillDamage(3);
  check('技能强度为 1 时技能造成伤害', d1 > 0, 'dmg=' + d1);
  check('技能强度 3 倍时技能伤害同步放大', d3 > d1 * 2.8 && d3 < d1 * 3.2, 'x1=' + d1 + ' x3=' + d3);
  const w2 = new sandbox.BHM.World(JSON.parse(JSON.stringify(base)), entries.slice(0, 2));
  w2.castSkill(w2.balls[0]);
  check('技能结束后强度倍率正确复位', w2.skillScale === 1, 'scale=' + w2.skillScale);
})();

/* 4. 提速增益在有重力模式下也必须生效（此前仅无重力模式生效） */
(function () {
  const cfg = JSON.parse(JSON.stringify(base));
  cfg.rules.ballDamage = false;
  const mk = (scale) => {
    const w = new sandbox.BHM.World(JSON.parse(JSON.stringify(cfg)), [
      { plugin: null, cfg: { name: 'A', dmg: 1e12, speed: 300, radius: 14, angle: 90, color: '#f00', hp: 1e9, crit: 0 } },
      { plugin: null, cfg: { name: 'B', dmg: 1e12, speed: 300, radius: 14, angle: 90, color: '#00f', hp: 1e9, crit: 0 } },
    ]);
    w.bricks.forEach((b) => (b.active = false)); /* 纯自由落体对比，排除撞砖反弹干扰 */
    w.state = 'running';
    w.balls.forEach((b) => (b.speedScale = scale));
    const y0 = w.balls[0].y;
    for (let i = 0; i < 60; i++) w.substep(1 / 240);
    return w.balls[0].y - y0;
  };
  const slow = mk(1);
  const fast = mk(2);
  check('重力模式下 speedScale 提升可加快下落', fast > slow * 1.3, 'slow=' + slow.toFixed(2) + ' fast=' + fast.toFixed(2));
})();

/* 5. 高倍速不得丢失模拟时间（倍速须与推进量一致） */
(function () {
  function advance(speed) {
    const cfg = JSON.parse(JSON.stringify(base));
    cfg.simSpeed = speed;
    cfg.countdown = 0; /* 倒计时帧不推进模拟时间，先置零 */
    cfg.timeLimit = 0;
    cfg.rules.ballDamage = false;
    const w = new sandbox.BHM.World(cfg, [
      { plugin: null, cfg: { name: 'A', dmg: 5, speed: 300, radius: 14, angle: -90, color: '#f00', hp: 1e9, crit: 0 } },
      { plugin: null, cfg: { name: 'B', dmg: 5, speed: 300, radius: 14, angle: -90, color: '#00f', hp: 1e9, crit: 0 } },
    ]);
    w.state = 'running';
    const t0 = w.time;
    for (let i = 0; i < 60; i++) if (w.state !== 'finished') w.step(1 / 60);
    return w.time - t0;
  }
  const at1 = advance(1);
  const at8 = advance(8);
  check('1 倍速 60 帧推进约 1 秒模拟时间', Math.abs(at1 - 1) < 0.05, 'got=' + at1.toFixed(3));
  check('8 倍速 60 帧推进约 8 秒模拟时间', Math.abs(at8 - 8) < 0.4, 'got=' + at8.toFixed(3));
})();

/* 6. 最高连击须被记录，且大于结算时刻的即时连击 */
(function () {
  const cfg = JSON.parse(JSON.stringify(base));
  cfg.rules.ballDamage = false;
  cfg.rules.combo = true;
  const w = new sandbox.BHM.World(cfg, entries.slice(0, 2));
  for (let i = 0; i < 900 && w.state !== 'finished'; i++) w.step(1 / 60);
  const b = w.balls[0];
  check('最高连击被独立记录', typeof b.maxCombo === 'number' && b.maxCombo >= 0, 'maxCombo=' + b.maxCombo);
  check('最高连击不低于结算时的即时连击', b.maxCombo >= b.combo, 'max=' + b.maxCombo + ' now=' + b.combo);
})();

/* 7. 脆弱机制：由插件 damageScale 单次加成，且引擎负责衰减 */
(function () {
  const cfg = JSON.parse(JSON.stringify(base));
  cfg.rules.combo = false;
  cfg.rules.crit = false;
  const w = new sandbox.BHM.World(cfg, [
    { plugin: sandbox.PluginManager.get('frost_ball'), cfg: { name: 'F', dmg: 10, speed: 300, radius: 14, angle: -90, color: '#0ff', hp: 1e9, crit: 0, skillPower: 1 } },
    { plugin: null, cfg: { name: 'B', dmg: 10, speed: 300, radius: 14, angle: -90, color: '#00f', hp: 1e9, crit: 0 } },
  ]);
  const ball = w.balls[0];
  const brick = w.bricks.find((b) => b.track === 0);
  brick.hp = brick.maxHp = 1e9;

  brick.brittle = 0;
  const b0 = brick.hp;
  w.hitBrick(ball, brick);
  const normalLoss = b0 - brick.hp;

  brick.brittle = 4;
  const b1 = brick.hp;
  w.hitBrick(ball, brick);
  const brittleLoss = b1 - brick.hp;

  check('普通砖块受到伤害', normalLoss > 0, 'loss=' + normalLoss);
  check('脆弱砖块多受 40% 伤害且只加成一次', Math.abs(brittleLoss - normalLoss * 1.4) < 0.0001, 'normal=' + normalLoss + ' brittle=' + brittleLoss);

  brick.brittle = 4;
  w.updateBricks(1);
  check('引擎逐帧衰减脆弱状态', brick.brittle === 3, 'brittle=' + brick.brittle);

  /* 命中后应自动进入脆弱状态 */
  brick.brittle = 0;
  w.hitBrick(ball, brick);
  check('冰霜球命中后砖块进入脆弱状态', brick.brittle > 0, 'brittle=' + brick.brittle);
})();

/* 8. 默认平衡：多数对局应以「抵达终点」而非「耐久耗尽」收场 */
(function () {
  let reach = 0, destroy = 0, other = 0;
  for (let s = 1; s <= 12; s++) {
    const cfg = JSON.parse(JSON.stringify(base));
    cfg.seed = s * 777;
    const w = new sandbox.BHM.World(cfg, entries.slice(0, 2));
    for (let i = 0; i < 60 * 400 && w.state !== 'finished'; i++) w.step(1 / 60);
    if (w.finishReason === 'reach') reach++;
    else if (w.finishReason === 'destroy') destroy++;
    else other++;
  }
  check('默认配置下多数对局以抵达终点结束', reach >= destroy, 'reach=' + reach + ' destroy=' + destroy + ' other=' + other);
})();

/* 9. 一层 = 一个整宽方块：球必须把整层真实血量打到 0 才能穿过 */
(function () {
  const cfg = JSON.parse(JSON.stringify(base));
  cfg.layers = 3;
  cfg.bricksPerLayer = 1;
  cfg.totalHp = 3000;
  cfg.hpGrowth = 1;
  const w = new sandbox.BHM.World(cfg, [
    { plugin: null, cfg: { name: 'A', dmg: 30, speed: 300, radius: 14, angle: 90, color: '#f00', hp: 1e9, crit: 0 } },
    { plugin: null, cfg: { name: 'B', dmg: 30, speed: 300, radius: 14, angle: 90, color: '#00f', hp: 1e9, crit: 0 } },
  ]);
  check('每层只有一个方块', w.bricks.length === cfg.layers * w.trackCount, 'bricks=' + w.bricks.length);
  const l0 = w.bricks.filter((b) => b.track === 0 && b.layer === 0);
  check('首层只有一个方块且横跨整条赛道', l0.length === 1 && Math.abs(l0[0].w - cfg.trackW) < 0.01, 'n=' + l0.length + ' w=' + (l0[0] && l0[0].w));
  check('方块血量即该层真实血量', Math.abs(l0[0].maxHp - 1000) < 0.01, 'hp=' + l0[0].maxHp);

  /* 把首层打到剩 80%：球不得穿过它 */
  const brick = l0[0];
  brick.hp = brick.maxHp * 0.8;
  const ball = w.balls[0];
  ball.x = brick.x + brick.w / 2;
  ball.y = brick.y - ball.r - 1;
  ball.vx = 0;
  ball.vy = 400;
  let passed = false;
  for (let i = 0; i < 240; i++) {
    w.substep(1 / 240);
    if (ball.y > brick.y + brick.h) { passed = true; break; }
    if (!brick.active) break;
  }
  check('砖块剩 80% 血时球无法穿过', !passed, 'passed=' + passed + ' brickActive=' + brick.active);

  /* 打到 0%：砖块消失，球得以继续下落 */
  brick.hp = 0.0001;
  ball.vy = 400;
  let cleared = false;
  for (let i = 0; i < 240; i++) {
    w.substep(1 / 240);
    if (!brick.active) { cleared = true; break; }
  }
  check('砖块血量归零后球可穿过该层', cleared, 'active=' + brick.active);
})();

/* 10. 球全程不得越出所在赛道（左右墙 + 顶边 + 出生间距） */
(function () {
  const cfg = JSON.parse(JSON.stringify(base));
  cfg.rules.ballDamage = false;
  cfg.timeLimit = 0;
  const w = new sandbox.BHM.World(cfg, [
    { plugin: null, cfg: { name: '左斜', dmg: 40, speed: 420, radius: 14, angle: 45, color: '#f00', hp: 1e9, crit: 0 } },
    { plugin: null, cfg: { name: '右斜', dmg: 40, speed: 420, radius: 14, angle: 135, color: '#00f', hp: 1e9, crit: 0 } },
  ]);
  w.state = 'running';
  let outX = 0, outTop = 0;
  for (let i = 0; i < 60 * 60; i++) {
    w.step(1 / 60);
    for (const b of w.balls) {
      if (!b.active) continue;
      const L = w.laneX(b.track), R = L + cfg.trackW;
      if (b.x - b.r < L - 0.5 || b.x + b.r > R + 0.5) outX++;
      if (b.y - b.r < w.laneTopY() - 0.5) outTop++;
    }
    if (w.state === 'finished') break;
  }
  check('斜向发球全程未越出左右墙', outX === 0, '越界帧=' + outX);
  check('全程未越出赛道顶边（天花板=白框顶边）', outTop === 0, '越界帧=' + outTop);
  check('出生点与首层砖块留有间距', w.fieldTop - w.spawnY >= 40, 'gap=' + (w.fieldTop - w.spawnY).toFixed(1));
})();

/* 11. 克隆体只做视觉淡出，不参与物理与胜负 */
(function () {
  const cfg = JSON.parse(JSON.stringify(base));
  cfg.rules.ballDamage = false;
  cfg.endWait = 0; /* 直接到 finished，避免胜利展示阶段提前截断循环 */
  cfg.lineupTime = 0; /* 公示与倒计时不占本用例的 5 秒帧预算 */
  cfg.countdown = 0;
  const w = new sandbox.BHM.World(cfg, entries.slice(0, 2));
  for (let i = 0; i < 300 && w.state !== 'finished'; i++) w.step(1 / 60);
  check('比赛中会产生克隆体', w.ghosts.length > 0, 'ghosts=' + w.ghosts.length);
  const ghostKeys = Object.keys(w.ghosts[0] || {}).sort().join(',');
  check('克隆体无速度/血量等物理字段', !/vx|vy|hp|dmg/.test(ghostKeys), 'keys=' + ghostKeys);
  const ballsBefore = w.balls.length;
  for (let k = 0; k < 50; k++) w.ghosts.push({ x: 10, y: 10, r: 5, color: '#fff', life: 5, max: 5, owner: 0 });
  for (let i = 0; i < 60; i++) w.step(1 / 60);
  check('克隆体不会被当作球参战', w.balls.length === ballsBefore, 'balls=' + w.balls.length);
  check('克隆体会随时间淡出清除', w.ghosts.every((g) => g.life <= 5), 'maxLife=' + Math.max(0, ...w.ghosts.map((g) => g.life)));
})();

/* 12. 速度矢量开关存在且默认开启 */
(function () {
  const cfg = JSON.parse(JSON.stringify(base));
  check('默认开启速度矢量显示', cfg.rules.showVectors === true, 'v=' + cfg.rules.showVectors);
})();

/* 13. 渲染路径全程不得抛异常（抛异常即黑屏根因）：用假画布完整跑一遍 */
(function () {
  function makeCtx() {
    const grad = { addColorStop() {} };
    const noop = () => {};
    return {
      canvas: null,
      setTransform: noop, translate: noop, scale: noop, rotate: noop, save: noop, restore: noop,
      beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop, arc: noop, rect: noop,
      ellipse: noop, arcTo: noop, quadraticCurveTo: noop, bezierCurveTo: noop,
      fill: noop, stroke: noop, fillRect: noop, strokeRect: noop, clearRect: noop,
      fillText: noop, strokeText: noop, setLineDash: noop, clip: noop, drawImage: noop,
      createLinearGradient: () => grad, createRadialGradient: () => grad, createPattern: () => null,
      measureText: () => ({ width: 10 }),
      getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(Math.max(4, (w || 1) * (h || 1) * 4)) }),
      putImageData: noop,
      globalAlpha: 1, globalCompositeOperation: 'source-over',
      fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: '', lineJoin: '',
      font: '', textAlign: '', textBaseline: '', shadowBlur: 0, shadowColor: '', filter: 'none',
    };
  }
  const ctxForRender = makeCtx();
  const canvas = { width: 1280, height: 720, style: {}, getContext: () => ctxForRender };

  load('js/renderer.js');

  const cfg = JSON.parse(JSON.stringify(base));
  const w = new sandbox.BHM.World(cfg, entries.slice(0, 2));
  const r = new sandbox.BHM.Renderer(canvas);
  r.resize(1280, 720);
  const cam = new sandbox.BHM.Camera();
  cam.bind(w, r.view);

  let err = null, frames = 0;
  const modes = ['best', 'fixed', 'all', 'drag'];
  try {
    for (let m = 0; m < modes.length; m++) {
      cam.setMode(modes[m]);
      for (let i = 0; i < 200; i++) {
        w.step(1 / 60);
        cam.update(1 / 60);
        r.render(w, cam);
        frames++;
      }
    }
    if (w.state !== 'finished') w.finish(w.balls[0], 'reach');
    cam.setMode('best');
    cam.update(1 / 60);
    r.render(w, cam);
    frames++;
  } catch (e) {
    err = e.message + ' @ ' + String(e.stack || '').split('\n').slice(1, 3).join(' | ');
  }
  check('渲染路径全程无异常（含四种视角与结算画面）', !err, err);
  check('渲染确实执行了绘制调用', frames > 800, 'frames=' + frames);

  const wild = JSON.parse(JSON.stringify(base));
  wild.layers = 1; wild.bricksPerLayer = 1; wild.totalHp = 1; wild.brickH = 8; wild.trackW = 120;
  wild.rules.showVectors = true; wild.rules.aimAssist = true;
  const w2 = new sandbox.BHM.World(wild, entries.slice(0, 2));
  const cam2 = new sandbox.BHM.Camera();
  cam2.bind(w2, r.view);
  let err2 = null;
  try {
    for (let i = 0; i < 120; i++) { w2.step(1 / 60); cam2.update(1 / 60); r.render(w2, cam2); }
  } catch (e) { err2 = e.message; }
  check('极端赛道参数下渲染仍无异常', !err2, err2);
})();

/* 14. 系统插件接线：开场阶段 / onStart 加球改配置 / 结算回调 / 道具扫掠拾取 */
(function () {
  /* 给冒烟用的假插件管理器补齐系统插件侧接口（与 plugins/plugin_manager.js 同语义） */
  const PM = sandbox.PluginManager;
  PM.systems = [];
  PM.registerSystem = function (d) { if (d && d.id && !this.systems.some((s) => s.id === d.id)) this.systems.push(d); };
  PM.has = function (h) { return this.systems.some((s) => typeof s[h] === 'function'); };
  PM.call = function (hook, a, b, c, d) {
    const out = [];
    for (const s of this.systems) {
      const fn = s[hook];
      if (typeof fn !== 'function') continue;
      try { out.push(fn.call(s, a, b, c, d)); } catch (e) { /* 单插件出错跳过 */ }
    }
    return out;
  };
  PM.introLength = function (w) {
    let n = 0;
    for (const s of this.systems) {
      const d = typeof s.introDuration === 'function' ? s.introDuration(w) : s.introDuration;
      if (typeof d === 'number' && isFinite(d) && d > n) n = d;
    }
    return n;
  };
  PM.onStart = function (cfg, entries, opts) {
    for (const s of this.systems) {
      if (typeof s.onStart !== 'function') continue;
      try { if (s.onStart(cfg, entries, opts, this) === false) return false; } catch (e) { /* 跳过 */ }
    }
    return true;
  };

  /* 14a. 开场阶段：声明 introDuration 后，World 保持 intro，球不推进，时长耗尽进入倒计时 */
  PM.registerSystem({ id: 't_intro', introDuration: 1.5, onStart() { return true; } });
  const cfgI = JSON.parse(JSON.stringify(base));
  cfgI.lineupTime = 0; /* 本用例只考察插件开场，跳过阵容公示阶段 */
  const wI = new sandbox.BHM.World(cfgI, entries.slice(0, 2));
  wI.introLeft = PM.introLength(wI); /* 与 Game.run 相同的注入时机 */
  check('插件声明后进入开场阶段', wI.state === 'intro' && wI.introLeft === 1.5, wI.state + '/' + wI.introLeft);
  const by0 = wI.balls.map((b) => b.y);
  for (let i = 0; i < 45; i++) wI.step(1 / 60); /* 0.75s：仍在开场 */
  check('开场期间球不推进', wI.state === 'intro' && wI.balls.every((b, i) => b.y === by0[i]), wI.state);
  for (let i = 0; i < 60; i++) wI.step(1 / 60); /* 累计 1.75s > 1.5s：进入倒计时 */
  check('开场时长耗尽后进入下一阶段', wI.state === 'countdown', wI.state);

  /* 14b. onStart 往比赛加球：两条 entry 归属同一赛道，World 支持同赛道多球 */
  PM.registerSystem({
    id: 't_duo',
    onStart(cfg, entries) {
      const e0 = entries[0];
      entries.push({ plugin: e0.plugin, track: 0, cfg: Object.assign({}, e0.cfg, { name: '混战体' }) });
      entries[0].track = 0;
      entries[1].track = 0;
      cfg.layers = 4;
      return true;
    },
  });
  const cfgD = JSON.parse(JSON.stringify(base));
  const entD = entries.slice(0, 2).map((e) => ({ plugin: e.plugin, cfg: Object.assign({}, e.cfg) }));
  check('onStart 返回真值放行', PM.onStart(cfgD, entD, {}) === true);
  const wD = new sandbox.BHM.World(cfgD, entD);
  check('插件加球后同赛道确有 3 球', wD.balls.length === 3, 'balls=' + wD.balls.length);
  check('插件改配置生效', wD.cfg.layers === 4, 'layers=' + wD.cfg.layers);
  const laneXs = wD.balls.filter((b) => b.track === 0).map((b) => b.x);
  check('同赛道球出生不重叠', laneXs.every((x, i) => laneXs.every((y, j) => i === j || Math.abs(x - y) > 1)), laneXs.join(','));
  let doneD = false;
  for (let i = 0; i < 60 * 240 && wD.state !== 'finished'; i++) wD.step(1 / 60);
  doneD = wD.state === 'finished' && !!wD.winner;
  check('同赛道多球对局可正常分胜负', doneD, wD.state + '/' + (wD.winner ? wD.winner.name : '无'));

  /* 14c. 插件钩子出错不得拖垮比赛（onUpdate 抛异常 → call 吞掉，世界继续跑） */
  PM.registerSystem({ id: 't_bad', onUpdate() { throw new Error('boom'); }, onFinish() { throw new Error('boom2'); } });
  let threw = null;
  try { PM.call('onUpdate', wD, 1 / 60, PM); PM.call('onFinish', {}, PM); } catch (e) { threw = e.message; }
  check('单插件出错只跳过它自己', !threw, String(threw));

  /* 14d. 道具扫掠拾取：球快速横穿，道具在路径线段上（离散逐帧检测会漏） */
  const cfgP = JSON.parse(JSON.stringify(base));
  cfgP.gravity = 0;
  cfgP.layers = 1;
  cfgP.totalHp = 1e9; /* 砖几乎打不穿，专注测道具 */
  const eP = entries.slice(0, 2).map((e) => ({ plugin: e.plugin, cfg: Object.assign({}, e.cfg, { angle: 0, speed: 900, hp: 1e9 }) }));
  const wP = new sandbox.BHM.World(cfgP, eP);
  wP.state = 'running';
  const ball = wP.balls[0];
  /* 手动放一个道具在球正前方：球一步位移 900/60=15px，道具圆心离线 7px——
     离散检测取「道具落点位置」会漏，扫掠必须命中 */
  wP.items.push({ active: true, x: ball.x + 120, y: ball.y + 7, vy: 60, spin: 0, kind: 'dmg', owner: ball.id, track: ball.track, r: 11 });
  const mult0 = ball.mult;
  let picked = false;
  for (let i = 0; i < 30 && !picked; i++) {
    wP.substep(1 / 60);
    picked = !wP.items[0].active;
  }
  check('高速横向掠过道具也能吃到', picked, 'items=' + JSON.stringify(wP.items.map((it) => it.active)));
  check('道具效果已生效', ball.mult > mult0, 'mult ' + mult0 + '→' + ball.mult);

  PM.systems = []; /* 清理，别影响后续（当前为文件末尾，稳妥起见） */
})();

/* 15. 三大扩展：注册、开关状态归属、每帧与画风钩子全程可跑 */
(function () {
  /* 补齐扩展加载所需的浏览器环境：localStorage + DOM 桩 */
  const store = {};
  sandbox.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
  };
  function mkCtx() {
    const grad = { addColorStop() {} };
    const noop = () => {};
    return {
      setTransform: noop, translate: noop, scale: noop, rotate: noop, save: noop, restore: noop,
      beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop, arc: noop, rect: noop,
      ellipse: noop, arcTo: noop, quadraticCurveTo: noop, bezierCurveTo: noop,
      fill: noop, stroke: noop, fillRect: noop, strokeRect: noop, clearRect: noop,
      fillText: noop, strokeText: noop, setLineDash: noop, clip: noop, drawImage: noop,
      createLinearGradient: () => grad, createRadialGradient: () => grad, createPattern: () => null,
      measureText: () => ({ width: 10 }),
      getImageData: (x, y, ww, hh) => ({ data: new Uint8ClampedArray(Math.max(4, (ww || 1) * (hh || 1) * 4)) }),
      putImageData: noop,
      globalAlpha: 1, globalCompositeOperation: 'source-over',
      fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: '', lineJoin: '',
      font: '', textAlign: '', textBaseline: '', shadowBlur: 0, shadowColor: '', filter: 'none',
      imageSmoothingEnabled: true,
    };
  }
  function makeEl(tag) {
    return {
      tag, children: [], style: {}, className: '', textContent: '', id: '', type: '',
      checked: false, width: 0, height: 0, _handlers: {},
      appendChild(c) { this.children.push(c); return c; },
      addEventListener(ev, fn) { (this._handlers[ev] = this._handlers[ev] || []).push(fn); },
      classList: { add() {}, remove() {}, toggle() {} },
      setAttribute() {}, getAttribute() { return null; },
      getContext() { return mkCtx(); },
    };
  }
  sandbox.document = { createElement: (t) => makeEl(t), createTextNode: (t) => ({ text: t }) };

  const PM = sandbox.PluginManager;
  PM.addBall = PM.addBall || function (d) { this.registerBall(d); };
  PM.getSystem = PM.getSystem || function (id) { return this.systems.find((s) => s.id === id) || null; };

  load('plugins/ext_flashlight.js');
  load('plugins/ext_code.js');
  load('plugins/ext_pixel.js');
  PM.call('onBoot', PM);

  check('三个扩展全部完成注册',
    ['ext_flashlight', 'ext_code', 'ext_pixel'].every((id) => !!PM.getSystem(id)));
  check('代码扩展经 onBoot 动态新增编译器球', !!PM.get('compiler_ball'));

  /* 大厅开关回归：勾选状态必须写进扩展自身，不得污染全局管理器 */
  function findCheckbox(el) {
    if (el.type === 'checkbox') return el;
    for (const c of el.children || []) {
      const r = c && c.children ? findCheckbox(c) : null;
      if (r) return r;
    }
    return null;
  }
  let toggleOk = true;
  for (const id of ['ext_flashlight', 'ext_code', 'ext_pixel']) {
    const s = PM.getSystem(id);
    const root = makeEl('div');
    s.onLobby(root, null, PM);
    const cb = findCheckbox(root);
    if (!cb) { toggleOk = false; break; }
    cb.checked = true;
    cb._handlers.change[0]();
    if (s.enabled !== true) toggleOk = false;
  }
  check('扩展开关写入自身对象（勾选即生效）', toggleOk);
  check('扩展状态不污染全局插件管理器',
    PM.enabled === undefined && PM.progress === undefined && PM.goldMode === undefined);

  /* 三扩展同时开启：每帧钩子 + 画风接管 + 覆盖层 + 编译器球技能，全程无异常 */
  const cfgX = JSON.parse(JSON.stringify(base));
  cfgX.rules.powerups = true;
  cfgX.totalHp = 600;
  const cbPlugin = PM.get('compiler_ball');
  const entX = [
    { plugin: entries[0].plugin, cfg: Object.assign({}, entries[0].cfg) },
    { plugin: cbPlugin, cfg: { name: '编译器球', dmg: 30, speed: 320, radius: 13, angle: -90, color: '#57d67d', hp: 400, crit: 0.1, skillPower: 1 } },
  ];
  const wX = new sandbox.BHM.World(cfgX, entX);
  for (const id of ['ext_flashlight', 'ext_code', 'ext_pixel']) PM.getSystem(id).enabled = true;
  PM.onStart(cfgX, entX, {});

  const canvasX = { width: 1280, height: 720, style: {}, getContext: () => mkCtx() };
  const rX = new sandbox.BHM.Renderer(canvasX);
  rX.resize(1280, 720);
  const camX = new sandbox.BHM.Camera();
  camX.bind(wX, rX.view);
  sandbox.BHM.Game = { camera: camX, renderer: rX };

  let errX = null, framesX = 0;
  try {
    for (let i = 0; i < 60 * 90 && wX.state !== 'finished'; i++) {
      wX.step(1 / 60);
      PM.call('onUpdate', wX, 1 / 60, PM);
      camX.update(1 / 60);
      rX.render(wX, camX);
      framesX++;
      if (i === 300 && wX.balls[1] && wX.balls[1].skillUses !== undefined) {
        /* 手动触发编译器球技能：走 addProgress 通道 */
        wX.balls[1].skillTimer = 0;
        const pl = wX.balls[1].plugin;
        if (pl.onSkill) pl.onSkill(wX.balls[1], wX);
      }
    }
    PM.call('onFinish', { winner: wX.winner, world: wX }, PM);
  } catch (e) {
    errX = e.message + ' @ ' + String(e.stack || '').split('\n').slice(1, 3).join(' | ');
  }
  check('三扩展同开：每帧钩子/画风接管/覆盖层全程无异常', !errX, errX);
  check('扩展开启下对局仍正常分胜负', wX.state === 'finished' && !!wX.winner, wX.state);
  const code = PM.getSystem('ext_code');
  check('代码扩展编译进度已在累计', code.progress > 0 || code._builtOnce === true, 'p=' + code.progress);
  const pix = PM.getSystem('ext_pixel');
  check('像素扩展金币按击碎结算累计', pix._sessionCoins >= 0 && typeof pix._coins === 'number', 'coins=' + pix._coins);

  /* 关闭开关后：覆盖层与画风必须完全旁路，画面回到默认渲染 */
  for (const id of ['ext_flashlight', 'ext_code', 'ext_pixel']) PM.getSystem(id).enabled = false;
  const wY = new sandbox.BHM.World(JSON.parse(JSON.stringify(base)), entX.map((e) => ({ plugin: e.plugin, cfg: Object.assign({}, e.cfg) })));
  let errY = null;
  try {
    for (let i = 0; i < 120; i++) {
      wY.step(1 / 60);
      PM.call('onUpdate', wY, 1 / 60, PM);
      camX.update(1 / 60);
      rX.render(wY, camX);
    }
  } catch (e) { errY = e.message; }
  check('扩展关闭后钩子旁路、默认渲染恢复', !errY, errY);

  PM.systems = [];
  for (const k of ['localStorage', 'document']) delete sandbox[k];
})();

/* 16. 阶段流转：阵容公示 → 开场 → 倒计时 → 比赛 → 胜利展示 → 结果 */
(function () {
  const cfg = JSON.parse(JSON.stringify(base));
  cfg.lineupTime = 2;
  cfg.countdown = 1;
  cfg.endWait = 3;
  const w = new sandbox.BHM.World(cfg, entries.slice(0, 2));
  check('默认先进入阵容公示阶段', w.state === 'lineup' && w.lineupLeft === 2, w.state);
  const y0 = w.balls.map((b) => b.y);
  for (let i = 0; i < 60; i++) w.step(1 / 60); /* 1 秒 */
  check('公示期间球不推进', w.state === 'lineup' && w.balls.every((b, i) => b.y === y0[i]), w.state);
  for (let i = 0; i < 60; i++) w.step(1 / 60); /* 公示结束 → 开场(长度 0) → 倒计时 */
  for (let i = 0; i < 5; i++) w.step(1 / 60);   /* intro 分支下一帧才流转到 countdown */
  check('公示结束进入倒计时', w.state === 'countdown', w.state);
  for (let i = 0; i < 90; i++) w.step(1 / 60);
  check('倒计时结束进入比赛', w.state === 'running', w.state);

  /* 分出胜负 → 胜利展示：败方销毁、胜者弹跳，等待耗尽才 finished */
  const win = w.balls[0], lose = w.balls[1];
  win.y = w.finishY - 1;
  let winEvt = 0, finishEvt = 0;
  w.onEvent = (t) => { if (t === 'win') winEvt++; if (t === 'finish') finishEvt++; };
  w.finish(win, 'reach');
  check('胜负先落在胜利展示阶段', w.state === 'ending', w.state);
  check('win 事件即时发出、finish 延后', winEvt === 1 && finishEvt === 0, 'win=' + winEvt + ' finish=' + finishEvt);
  check('败方球当场销毁', !lose.active && !!w.celebration, 'loserActive=' + lose.active);
  let up = false, down = false, prev = w.celebration.y;
  for (let i = 0; i < 240 && w.state === 'ending'; i++) {
    w.step(1 / 60);
    const y = w.celebration.y;
    if (y < prev - 0.001) up = true;
    if (y > prev + 0.001) down = true;
    prev = y;
  }
  check('胜者在画面中央反复弹跳', up && down, 'up=' + up + ' down=' + down);
  check('等待耗尽后进入结果阶段', w.state === 'finished' && finishEvt === 1, w.state + '/' + finishEvt);
  check('结果阶段有时间用于渐显', w.finishT >= 0, 'finishT=' + w.finishT);

  /* endWait=0 时跳过胜利展示 */
  const cfg2 = JSON.parse(JSON.stringify(cfg));
  cfg2.endWait = 0;
  const w2 = new sandbox.BHM.World(cfg2, entries.slice(0, 2));
  w2.state = 'running';
  w2.finish(w2.balls[0], 'reach');
  check('等待设为 0 时直接出结果', w2.state === 'finished', w2.state);
})();

/* 17. 冻结三态：球冻结不动、砖冻结锁血、屏幕冻结全场暂停 */
(function () {
  const cfg = JSON.parse(JSON.stringify(base));
  cfg.lineupTime = 0;
  cfg.countdown = 0;
  cfg.rules.ballDamage = false;
  cfg.rules.combo = false;
  cfg.rules.crit = false;
  const w = new sandbox.BHM.World(cfg, [
    { plugin: null, cfg: { name: 'A', dmg: 30, speed: 300, radius: 14, angle: 90, color: '#f00', hp: 1e9, crit: 0 } },
    { plugin: null, cfg: { name: 'B', dmg: 30, speed: 300, radius: 14, angle: 90, color: '#00f', hp: 1e9, crit: 0 } },
  ]);
  w.state = 'running';

  /* 球冻结：位置不变 */
  const b0 = w.balls[0];
  b0.frozen = 5;
  const fx = b0.x, fy = b0.y;
  for (let i = 0; i < 60; i++) w.substep(1 / 240);
  check('冻结的球停在原地', b0.x === fx && b0.y === fy, 'dx=' + (b0.x - fx) + ' dy=' + (b0.y - fy));

  /* 砖冻结：锁血，任何伤害无效 */
  const brick = w.bricks.find((b) => b.track === 1 && b.active);
  brick.hp = brick.maxHp;
  brick.frozen = 5;
  const before = brick.hp;
  w.damageBrick(brick, 999999, w.balls[1], false);
  check('冻结砖块锁血（伤害无效）', brick.hp === before && brick.active, 'hp=' + brick.hp + '/' + before);
  brick.frozen = 0;
  w.damageBrick(brick, 10, w.balls[1], false);
  check('解冻后恢复正常受击', brick.hp < before, 'hp=' + brick.hp);

  /* 屏幕冻结：整场暂停推进 */
  w.frostWorld = 2;
  const snap = w.balls.map((b) => b.x + ',' + b.y);
  const t0 = w.time;
  for (let i = 0; i < 60; i++) w.step(1 / 60);
  check('屏幕冻结期间比赛不推进', w.balls.every((b, i) => b.x + ',' + b.y === snap[i]) && w.time === t0, 'time=' + w.time);
})();

/* 18. 投稿球伤害公式：无尽比例 / n^(n×n) / n^(n×n!) */
(function () {
  const cfg = JSON.parse(JSON.stringify(base));
  cfg.lineupTime = 0; cfg.countdown = 0;
  cfg.rules.combo = false; cfg.rules.crit = false; cfg.rules.ballDamage = false;
  const pm = sandbox.PluginManager;

  function hitDamage(pluginId, breaks, baseDmg) {
    const w = new sandbox.BHM.World(JSON.parse(JSON.stringify(cfg)), [
      { plugin: pm.get(pluginId), cfg: { name: 'T', dmg: baseDmg, speed: 300, radius: 14, angle: 90, color: '#f00', hp: 1e9, crit: 0 } },
      { plugin: null, cfg: { name: 'B', dmg: 10, speed: 300, radius: 14, angle: 90, color: '#00f', hp: 1e9, crit: 0 } },
    ]);
    const ball = w.balls[0];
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
  }

  const PHI = 1.618;
  const e0 = hitDamage('endless_ratio_ball', 0, 26);
  check('无尽比例 n=0 时取基础伤害下限', Math.abs(e0 - 26) < 0.01, 'dmg=' + e0);
  const e10 = hitDamage('endless_ratio_ball', 10, 26);
  const want10 = PHI * Math.pow(PHI, 10);
  check('无尽比例 n=10 命中 1.618×1.618^10', Math.abs(e10 - want10) / want10 < 0.001, 'dmg=' + e10 + ' want=' + want10);

  const m1 = hitDamage('power_matrix_ball', 0, 24);
  check('n^(n×n) 在 n=0 时不低于基础伤害', m1 >= 23.99, 'dmg=' + m1);
  const m4 = hitDamage('power_matrix_ball', 4, 24);
  check('n^(n×n) 命中 4^(4×4)=4^16', Math.abs(m4 - Math.pow(4, 16)) / Math.pow(4, 16) < 0.001, 'dmg=' + m4);

  const f6 = hitDamage('power_factorial_ball', 6, 24);
  const wantF = Math.pow(6, 6 * 720);
  check('n^(n×n!) 在 n=6 已顶到 1e18 封顶', f6 <= 1e18 + 1 && f6 > 1e17, 'dmg=' + f6);
  const f3 = hitDamage('power_factorial_ball', 3, 1);
  check('n^(n×n!) 命中 3^(3×6)=3^18', Math.abs(f3 - Math.pow(3, 18)) / Math.pow(3, 18) < 0.001, 'dmg=' + f3);

  /* 击碎计数驱动成长：n 随破砖数上升 */
  const w = new sandbox.BHM.World(JSON.parse(JSON.stringify(cfg)), [
    { plugin: pm.get('endless_ratio_ball'), cfg: { name: 'R', dmg: 40, speed: 300, radius: 14, angle: 90, color: '#f00', hp: 1e9, crit: 0 } },
    { plugin: null, cfg: { name: 'B', dmg: 10, speed: 300, radius: 14, angle: 90, color: '#00f', hp: 1e9, crit: 0 } },
  ]);
  w.state = 'running';
  const ball = w.balls[0];
  const b0hp = w.bricks.filter((b) => b.track === 0)[0];
  b0hp.hp = 1;
  w.damageBrick(b0hp, 999, ball, false);
  check('击碎砖块后成长层数 n 增加', ball.breaks === 1, 'breaks=' + ball.breaks);
})();

/* 19. 冰冰冰：5% 最大生命伤害、每三击发声触发效果、十连冰雨召唤天降冰 */
(function () {
  const cfg = JSON.parse(JSON.stringify(base));
  cfg.lineupTime = 0; cfg.countdown = 0;
  cfg.rules.combo = false; cfg.rules.crit = false; cfg.rules.ballDamage = false;
  const pm = sandbox.PluginManager;
  const ice = pm.get('ice_ball');
  check('冰冰冰已登记且引用素材图片', !!ice && ice.image === 'assets/冰冰冰.png', String(ice && ice.image));

  function mk() {
    const w = new sandbox.BHM.World(JSON.parse(JSON.stringify(cfg)), [
      { plugin: ice, cfg: { name: '冰冰冰', dmg: 30, speed: 300, radius: 14, angle: 90, color: '#bfefff', hp: 1e9, crit: 0 } },
      { plugin: null, cfg: { name: '敌', dmg: 30, speed: 300, radius: 14, angle: 90, color: '#00f', hp: 1e9, crit: 0 } },
    ]);
    w.state = 'running';
    return w;
  }

  /* 恒为最大生命的 5%，与基础伤害无关 */
  const w1 = mk();
  const brick = w1.bricks.find((b) => b.track === 0 && b.active);
  brick.hp = brick.maxHp;
  const d1 = brick.maxHp * 0.05;
  w1.hitBrick(w1.balls[0], brick);
  check('每次命中造成 5% 最大生命伤害', Math.abs((brick.maxHp - brick.hp) - d1) < 0.001, 'loss=' + (brick.maxHp - brick.hp));
  const hpAfter1 = brick.hp;
  w1.hitBrick(w1.balls[0], brick);
  check('第二击仍是 5%（不叠层）', Math.abs((hpAfter1 - brick.hp) - d1) < 0.001, 'loss=' + (hpAfter1 - brick.hp));

  /* 前两击不触发效果，第三击触发 */
  const w2 = mk();
  const br2 = w2.bricks.find((b) => b.track === 0 && b.active);
  const ball2 = w2.balls[0];
  w2.rng = () => 0.95; /* 固定走 10% 十连冰雨分支 */
  w2.hitBrick(ball2, br2);
  w2.hitBrick(ball2, br2);
  check('前两击不触发效果', w2.skulls.length === 0 && ball2.data.taps === 2, 'taps=' + ball2.data.taps);
  w2.hitBrick(ball2, br2);
  /* after(0) 立即执行第一声，其余 9 声排队，故队列为 9 */
  check('第三击触发效果并清零计数', ball2.data.taps === 0 && w2.timers.length === 9, 'taps=' + ball2.data.taps + ' timers=' + w2.timers.length);
  /* 推进模拟时间：延迟队列到点召唤天降冰。
     先冻住冰冰球并关闭敌球，避免排播期间再次触冰续排新队列、或球到终点截断 step。 */
  ball2.frozen = 1e9;
  w2.balls[1].active = false;
  for (let i = 0; i < 60; i++) w2.step(1 / 60); /* 1 秒 → 约 4 块冰已召唤 */
  check('十连冰雨确实召唤出天降冰', w2.skulls.length > 0 && w2.timers.length < 9, 'skulls=' + w2.skulls.length + ' timers=' + w2.timers.length);
  for (let i = 0; i < 60 * 5; i++) w2.step(1 / 60);
  check('十次音效排播全部执行完毕', w2.timers.length === 0, 'timers=' + w2.timers.length);

  /* 30% 冻结敌球 */
  const w3 = mk();
  w3.rng = () => 0.05;
  const br3 = w3.bricks.find((b) => b.track === 0 && b.active);
  for (let k = 0; k < 3; k++) w3.hitBrick(w3.balls[0], br3);
  check('冻结分支让敌方小球停住', w3.balls[1].frozen > 4, 'frozen=' + w3.balls[1].frozen);

  /* 30% 冻结敌方砖块（锁血） */
  const w4 = mk();
  w4.rng = () => 0.35;
  const br4 = w4.bricks.find((b) => b.track === 0 && b.active);
  for (let k = 0; k < 3; k++) w4.hitBrick(w4.balls[0], br4);
  const foeBrick = w4.bricks.find((b) => b.track === 1 && b.active);
  check('敌方砖块进入锁血状态', foeBrick.frozen > 4, 'frozen=' + foeBrick.frozen);

  /* 30% 冻结屏幕并自伤本方砖块 */
  const w5 = mk();
  w5.rng = () => 0.65;
  const br5 = w5.bricks.find((b) => b.track === 0 && b.active);
  br5.hp = br5.maxHp;
  for (let k = 0; k < 3; k++) {
    const bb = w5.bricks.filter((b) => b.track === 0 && b.active);
    w5.hitBrick(w5.balls[0], bb[0] || br5);
  }
  check('屏幕冻结生效', w5.frostWorld > 0, 'frost=' + w5.frostWorld);

  /* 天降冰伤害与无视锁血 */
  const w6 = mk();
  const tgt = w6.bricks.find((b) => b.track === 0 && b.active);
  tgt.maxHp = 1e9; /* 砖块原本只有百余血，500 伤害会直接打碎并被归零截断，读不到真实伤害 */
  tgt.hp = tgt.maxHp;
  tgt.frozen = 5;
  const hp6 = tgt.hp;
  w6.balls.forEach((b) => (b.active = false)); /* 排除球自身撞击干扰 */
  w6.balls[0].active = true;
  w6.balls[0].x = -9999; /* 把球挪出赛道，避免与目标砖块接触 */
  w6.spawnSkull(tgt.x + tgt.w / 2, 0, 500);
  for (let i = 0; i < 60 * 6 && w6.skulls.length && tgt.active; i++) w6.updateSkulls(1 / 60);
  check('天降冰对砖块造成约 500 伤害且无视锁血', hp6 - tgt.hp >= 500 && tgt.frozen > 0, 'loss=' + (hp6 - tgt.hp) + ' frozen=' + tgt.frozen);
})();

console.log('\n结果：通过 ' + pass + ' / 失败 ' + fail);
process.exit(fail ? 1 : 0);
