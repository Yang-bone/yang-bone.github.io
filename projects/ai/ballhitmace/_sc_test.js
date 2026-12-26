/* 存档码模块回归测试：编码/解码往返、容错、战绩、扩展写回 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  ok  ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra ? '  [' + extra + ']' : '')); }
}

/* --- 浏览器环境替身 --- */
const store = {};
const sandbox = {
  console, JSON, Math, TextEncoder, TextDecoder, btoa, atob, parseInt, parseFloat, isFinite, String, Number, Array, Object, Date,
  localStorage: {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  },
  location: { origin: 'https://example.com', pathname: '/index.html', search: '' },
  navigator: {},
  document: { getElementById: () => null, querySelectorAll: () => [], createElement: () => ({ style: {} }) },
  window: {},
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, 'js/savecode.js'), 'utf8'), sandbox, { filename: 'js/savecode.js' });
const SC = sandbox.BHM.SaveCode;

/* --- 一份贴近真实的 Lobby 状态 --- */
const state = {
  cameraMode: 'all',
  record: true,
  sound: false,
  includeHistory: false,
  balls: [
    { name: '冰冰冰', pluginId: 'ice_ball', dmg: 26, speed: 300, radius: 14, angle: 45, color: '#bfefff', hp: 340, crit: 8, skillPower: 1, team: 0 },
    { name: '无尽比例', pluginId: 'endless_ratio_ball', dmg: 3, speed: 320, radius: 12, angle: -45, color: '#7ac74f', hp: 300, crit: 12, skillPower: 2.5 },
  ],
  track: {
    trackName: '地狱冰墙', layers: 14, bricksPerLayer: 1, totalHp: 60000, hpGrowth: 1.4,
    brickH: 26, brickGap: 8, trackW: 300, laneGap: 70, topPad: 170, spawnGap: 60, finishPad: 90,
    gravity: 620, damping: 1, elasticity: 1, timeLimit: 180, simSpeed: 4, countdown: 3,
    lineupTime: 2, endWait: 3, seed: 12345, vectorScale: 17,
    rules: {
      ballDamage: true, contactDmg: 2, ballCollision: false, combo: true, crit: false,
      powerups: true, movingBricks: true, respawn: true, shrinkOnHit: false,
      speedOnHit: true, aimAssist: true, showVectors: false, overtime: true,
    },
  },
};

/* 扩展本地状态 */
store['bhm_ext_flashlight'] = '1';
store['bhm_ext_code_on'] = '0';
store['bhm_ext_pixel_on'] = '1';
store['bhm_ext_pixel_coin'] = '88';
store['bhm_ext_code_builds'] = '7';

const code = SC.encode(state);
console.log('  存档码长度 =', code.length, '| 前缀 =', code.slice(0, 8));

check('存档码以 v1- 开头', /^v1-[0-9a-z]+-/.test(code), code.slice(0, 12));
check('存档码为 URL 安全字符（无 + / =）', /^[v0-9\-]+[0-9a-zA-Z\-_]*$/.test(code));

const back = SC.decode(code);
check('解码成功', back.ok === true, back.error);
const st = back.state || {};

if (back.ok) {
  check('视角与录制/音效还原', st.cameraMode === 'all' && st.record === true && st.sound === false);
  check('球数量还原', st.balls.length === 2);
  check('球属性逐字还原',
    st.balls[0].name === '冰冰冰' && st.balls[0].pluginId === 'ice_ball' && st.balls[0].color === '#bfefff' &&
    st.balls[0].team === 0 && st.balls[1].skillPower === 2.5 && st.balls[1].angle === -45,
    JSON.stringify(st.balls[1]));
  check('未组队的球不产生 team 字段', !Object.prototype.hasOwnProperty.call(st.balls[1], 'team'));
  check('赛道参数还原',
    st.track.trackName === '地狱冰墙' && st.track.layers === 14 && st.track.totalHp === 60000 &&
    st.track.hpGrowth === 1.4 && st.track.seed === 12345 && st.track.vectorScale === 17 && st.track.simSpeed === 4);
  check('规则开关逐位还原',
    st.track.rules.ballDamage === true && st.track.rules.ballCollision === false &&
    st.track.rules.combo === true && st.track.rules.crit === false && st.track.rules.respawn === true &&
    st.track.rules.speedOnHit === true && st.track.rules.aimAssist === true &&
    st.track.rules.showVectors === false && st.track.rules.overtime === true,
    JSON.stringify(st.track.rules));
  check('反伤数值还原', st.track.rules.contactDmg === 2, 'cd=' + st.track.rules.contactDmg);
  check('扩展开关与进度还原',
    st.ext.fl === 1 && st.ext.co === 0 && st.ext.px === 1 && st.ext.coin === 88 && st.ext.builds === 7,
    JSON.stringify(st.ext));
  check('不含战绩时不输出 history', st.history === null);
}

/* 中文名与 emoji 之外的全字符集安全性（中文必须能原样还原） */
const cn = SC.decode(SC.encode(Object.assign({}, state, {
  track: Object.assign({}, state.track, { trackName: '中文赛道名 · 全角￥＆＃％' }),
  balls: [{ name: '名字,含"引号\'和{括号}:分号;斜杠/反斜杠\\', pluginId: '', dmg: 1, speed: 1, radius: 1, angle: 0, color: '#fff', hp: 1, crit: 0, skillPower: 1 }],
})));
check('特殊字符与中文原样还原',
  cn.ok && cn.state.track.trackName === '中文赛道名 · 全角￥＆＃％' &&
  cn.state.balls[0].name === '名字,含"引号\'和{括号}:分号;斜杠/反斜杠\\',
  cn.error || JSON.stringify(cn.state.balls[0].name));

/* 容错：粘贴整条链接 */
const url = SC.buildShareUrl(code);
check('分享链接形如 ?SVW=', /index\.html\?SVW=v1-/.test(url));
check('粘贴整条链接也能解码', SC.decode(url).ok === true);
const res = SC.decode(url);
check('链接解码后配置仍一致', res.ok && res.state.track.seed === 12345);
check('纯码可直接解码', SC.decode(code).ok === true);
check('别名参数 savecode 同样识别', SC.decode('?savecode=' + code).ok === true);
check('链接带其他参数与锚点也能取码', SC.decode('https://a.com/p?x=1&SVW=' + code + '#top').ok === true);

/* 容错：坏码 */
check('空字符串被拒', SC.decode('').ok === false);
check('乱码被拒', SC.decode('hello-world').ok === false, SC.decode('hello-world').error);
check('只有问号残片给出可读提示', /完整链接/.test(SC.decode('?SVW=abc').error || ''), SC.decode('?SVW=abc').error);
const truncated = code.slice(0, code.length - 20);
check('被截断的码校验不符并提示', SC.decode(truncated).ok === false && /截断|解析/.test(SC.decode(truncated).error), SC.decode(truncated).error);
const tampered = code.slice(0, -1) + (code.slice(-1) === 'a' ? 'b' : 'a');
check('被改动的码被拒', SC.decode(tampered).ok === false);
check('未来版本被拒', SC.decode('v9-zz-' + code.split('-').slice(2).join('-')).ok === false);

/* 错误信息必须是中文可读 */
check('错误提示为中文', /[一-龥]/.test(SC.decode('xx').error || ''));

/* 战绩 */
store['bhm_history'] = '[]';
SC.addResult({ when: '2026-12-13 16:00:00', winner: '冰冰冰', time: '12.34s', reason: '率先抵达终点', track: '地狱冰墙' });
SC.addResult({ when: '2026-12-13 16:05:00', winner: '无尽比例', time: '9.10s', reason: '对手全部出局', track: '默认赛道' });
const hist = SC.readHistory();
check('战绩按最新在前记录', hist.length === 2 && hist[0].winner === '无尽比例', JSON.stringify(hist.map(h => h.winner)));
const withHist = SC.decode(SC.encode(Object.assign({}, state, { includeHistory: true })));
check('勾选后存档码携带战绩', withHist.ok && withHist.state.history.length === 2, withHist.error);

/* 战绩条数上限 */
for (let i = 0; i < 60; i++) SC.addResult({ when: 'x', winner: 'w' + i });
check('战绩最多保留 50 条', SC.readHistory().length === 50, 'len=' + SC.readHistory().length);
SC.clearHistory();
check('清空战绩生效', SC.readHistory().length === 0);

/* 扩展写回 localStorage */
store['bhm_ext_flashlight'] = '0';
store['bhm_ext_pixel_on'] = '0';
store['bhm_ext_pixel_coin'] = '0';
SC.applyExtToStorage({ fl: 1, co: 0, px: 1, coin: 123, builds: 9 });
check('扩展开关写回本地存储',
  store['bhm_ext_flashlight'] === '1' && store['bhm_ext_pixel_on'] === '1' &&
  store['bhm_ext_code_on'] === '0' && store['bhm_ext_pixel_coin'] === '123' && store['bhm_ext_code_builds'] === '9',
  JSON.stringify(store));

/* URL 参数读取 */
sandbox.location.search = '?SVW=' + encodeURIComponent(code);
check('能从地址栏读到存档码', SC.readUrlCode() === code);
sandbox.location.search = '?foo=1';
check('无存档码时返回 null', SC.readUrlCode() === null);
sandbox.location.search = '?SVW=not-a-valid-code';
const consumed = SC.consumeUrl();
check('坏码时 consumeUrl 返回空并记录原因', consumed === null && /格式|截断|解析/.test(SC._urlError || ''), SC._urlError);
SC._urlError = null;

/* applyToLobby 的健壮性（Lobby 缺方法也不能崩） */
let applied = null;
const fakeLobby = { track: null, balls: null, cameraMode: 'best', record: false, sound: false, renderBallSlots() { applied = 'rendered'; } };
check('applyToLobby 对缺方法的大厅不报错', SC.applyToLobby(fakeLobby, withHist.state) === true && fakeLobby.track.layers === 14);
check('applyToLobby 空参数安全', SC.applyToLobby(null, null) === false);

console.log('\n存档码测试：通过 ' + pass + ' / 失败 ' + fail);
process.exit(fail ? 1 : 0);
