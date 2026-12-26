/* 一次性补丁：bilud.md 补充本轮改动说明 */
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
`纯 HTML + Canvas + JavaScript 实现，不依赖任何构建工具、不加载任何图片素材，界面与画面中均不使用表情符号。`,
`纯 HTML + Canvas + JavaScript 实现，不依赖任何构建工具，界面与画面中均不使用表情符号。
可选接入 assets/ 目录内的图片与音频素材（球贴图、音效、背景音乐）；素材缺失时自动回退为纯色球与 WebAudio 合成音，不影响运行。`,
'intro');

apply(
`│   ├── ghost_ball.js/.css         幽灵球     周期性相位穿透，技能窃取增益
│   └── template_ball.js/.css      自定义模板 复制它即可新增一个球
`,
`│   ├── ghost_ball.js/.css         幽灵球     周期性相位穿透，技能窃取增益
│   ├── endless_ratio_ball.js/.css 无尽比例   伤害 = 1.618 × 1.618^n，n 为累计击碎层数
│   ├── power_matrix_ball.js/.css  n^(n×n)    伤害 = n^(n×n)，双重指数爬坡
│   ├── power_factorial_ball.js/.css n^(n×n!) 伤害 = n^(n×n!)，破砖数稍增即爆量
│   ├── ice_ball.js/.css           冰冰冰     贴图球，恒定削 5% 最大生命，每三击随机冰霜效果
│   └── template_ball.js/.css      自定义模板 复制它即可新增一个球
`,
'balllist');

apply(
`├── config/`,
`├── assets/                    素材（可选）：冰冰冰.png 球贴图、冰冰冰.mp3 音效、五段背景音乐、若干 wav 采样
├── config/`,
'assets');

apply(
`- 参赛球数：2 / 3 / 4 个球同场，赛道数量随之扩展。`,
`- 参赛球数：2 / 3 / 4 个球同场，也可选「自定义」手填数量（上限 8，防止卡顿）；勾选同赛道队伍可让多个球共用一条赛道协作对战。`,
'ballcount');

apply(
`- 赛道：层级数、每层砖块数、砖块总血量、层间血量倍率、砖块高度、层间距、赛道宽度、赛道间隔、顶部留白、终点前留白。`,
`- 赛道：层级数、每层砖块数（一层即一个整宽方块，必须打到 0% 才能穿过）、砖块总血量、层间血量倍率、砖块高度、层间距、赛道宽度、赛道间隔、顶部留白、终点前留白、阵容公示秒数、结果等待秒数。`,
'trackcfg');

apply(
`空格 暂停 · V 循环切换视角 · T 矢量开关 · F 释放领先球技能 · O 跳过开场动画 · 1/2/3/4 调速`,
`空格 暂停 · V 循环切换视角 · T 矢量开关 · F 释放领先球技能 · O 跳过阵容公示 / 开场动画 / 胜利展示 · 1/2/3/4 调速`,
'keys');

apply(
`## 新增一个球`,
`## 比赛阶段流程

阵容公示 → 开场动画（可被插件接管）→ 倒计时 → 比赛 → 胜利展示 → 结果面板渐显。

- 阵容公示：默认 2 秒（赛道设置可调，设 0 关闭）。画面中央列出各队伍与球员（球名、颜色、技能），到时自动淡出，O 键可提前跳过。
- 分出胜负的瞬间：其余队伍的球当场销毁，只留胜者球在画面中央自由弹跳（落地触发音效），顶栏提示「胜利展示（O 跳过）」。
- 等待期（默认 3 秒，O 键跳过）走完后，结果面板以 0.6 秒渐显；「再来一次」不会残留上一场的结算框。
- 结果等待设为 0 时跳过弹跳阶段，直接出结果。

## 素材接入

js/sound.js 与 js/renderer.js 提供三类接口，插件与扩展都可直接调用：

- Sound.playAsset('assets/xx.mp3', rate, vol)：播放素材音效，rate 可用于升调（冰冰冰十连音即 rate = 1 + k × 0.12）。
- Sound.playBgm(path) / Sound.stopBgm() / Sound.setBgmAudible(flag)：背景音乐循环与开关。
- loadImage(path)：球插件用 image 字段声明贴图，画面按圆形裁剪绘制；贴图缺失自动回退纯色球。

原有 WebAudio 合成音全部保留，素材文件不存在时功能照常，不报错。

## 投稿球

| 球 | 伤害 | 特点 |
| --- | --- | --- |
| 无尽比例 | 1.618 × 1.618^n | n 为累计击碎层数，低于基础伤害时取基础伤害，封顶 1e18 |
| n^(n×n) | n^(n×n) | 前几层很弱，破 8 层后瞬间起飞 |
| n^(n×n!) | n^(n×n!) | 增长最陡，n=6 已顶到封顶 |
| 冰冰冰 | 恒定砖块最大生命的 5% | 不叠层，与基础伤害无关 |

成长型三球都通过 damageScale 把本次伤害改写为公式值（返回 want / dmg），n 取 ball.breaks，即该球亲手击碎的砖块层数，由引擎在 damageBrick 把血量结算到 0 时自增。

冰冰冰每碰砖三次播放一次 assets/冰冰冰.mp3，随后按权重抽取四档效果之一：

- 30% 冻结敌方小球 5 秒：物理完全停走，外表覆冰壳，期间不显示速度矢量。
- 30% 冻结敌方所有砖块 5 秒：进入锁血状态，任何伤害都被拦截并弹出「锁血」提示，解冻后恢复正常受击。
- 30% 冻结屏幕一次：整场暂停推进（画面覆霜、顶栏提示「屏幕冻结中」），同时对本方所有砖块造成其最大生命 50% 的伤害。
- 10% 十连冰雨：连播 10 次音效且每次升调，同时召唤 10 块天降冰，每块对砖块造成 500 伤害；天降冰无视锁血（施加前临时解冻），能砸穿自己冻住的砖墙。

冻结与延迟事件由 js/world.js 作为通用能力提供，任何插件都能复用：状态字段 ball.frozen / brick.frozen / world.frostWorld，接口 world.after(sec, fn) 延迟队列、world.spawnSkull(x, track, dmg) 天降冰实体。

## 新增一个球`,
'sections');

apply(
"`node _smoke_test.js` 会在 Node 里加载核心逻辑跑完整十局（含 4 球、无重力、超高血量、再生移动砖、全规则、极端参数等），校验每局都能收敛出胜者且数值不出现 NaN / Infinity。",
"`node _smoke_test.js` 会在 Node 沙箱里加载核心逻辑跑 95 项断言：完整十局对战（含 4 球、无重力、超高血量、再生移动砖、全规则、极端参数等）校验每局都能收敛出胜者且数值不出现 NaN / Infinity；另有阶段流转（公示 → 开场 → 倒计时 → 比赛 → 胜利展示 → 结果）、冻结三态、投稿球伤害公式、冰冰冰全套机制四组专项用例。\n\n注意浮点精度：1e24 量级下血量差会被量化（该量级最小间隔约 1.3 亿），断言单次伤害时应捕获结算入口收到的 dmg 参数，而不是从 hp 反推。",
'smoke');

fs.writeFileSync(p, s, 'utf8');
console.log('done, applied ' + n);
