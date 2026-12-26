/* template_ball.js — 自定义球模板（复制本文件改个名字就是你的新球）
 *
 * 使用步骤：
 * 1. 复制本文件为 ball/my_ball.js 与 ball/my_ball.css
 * 2. 修改下面 registerBall 里的 id / name / color / desc
 * 3. 在 js/ball_registry.js 里加一行登记
 * 4. 刷新网页，大厅的球选择列表就会出现你的新球
 *
 * 可用钩子（全部可选，不写就不生效）：
 *   onCreate(ball)                     比赛开始时初始化 ball.data
 *   onUpdate(ball, world, dt)          每帧调用，改速度/计时器等
 *   damageScale(ball, brick, world, d) 返回本次对 brick 的伤害倍率（默认 1）
 *   onHitBrick(ball, brick, world, d)  命中砖块后（d 为实际伤害）
 *   onPierce(ball, brick, world, d)    返回 true = 本次碰撞不反弹（穿透）
 *   onSkill(ball, world)               技能触发（间隔由 skillInterval 秒控制）
 *   onHitBall(ball, other, world)      与其他球碰撞时
 *   onBrickBreak(ball, brick, world)   击碎砖块时
 *   onDrawBadge(ball, world, ctx)      在球头顶画自定义标记
 *
 * world 常用 API：
 *   world.damageBrick(brick, dmg, ball, showText)  对砖块造成伤害
 *   world.spawnShard(ball)                         派生一枚碎片子球
 *   world.popText(x, y, text, color)               飘字
 *   world.fx.push({type:'boom'|'frost'|'bolt'|'drill', ...})  特效
 *   world.shake(mag, dur)                          镜头震动
 *   world.bricks / world.balls / world.pick(arr) / world.fmt(n)
 */
(function () {
  PluginManager.registerBall({
    id: 'template_ball',
    name: '自定义模板',
    color: '#9aa0a6',
    desc: '示例球：每4秒伤害+15%，可改文件扩展',
    skillName: '示例增幅',
    skillInterval: 4,

    onCreate(ball) {
      ball.data.stack = 0;
    },

    onSkill(ball, world) {
      ball.data.stack++;
      ball.mult = 1 + ball.data.stack * 0.15;
      world.popText(ball.x, ball.y - 24, '增幅 x' + ball.mult.toFixed(2), '#cfd4da');
    },

    onHitBrick(ball, brick, world, dmg) {
      world.fx.push({ type: 'drill', x: brick.x + brick.w / 2, y: brick.y + brick.h / 2, life: 0.2, color: '#cfd4da' });
    },
  });
})();
