/* pierce_ball.js — 穿透钻
 * 特性：命中时不反弹，直接穿透砖块继续前进（穿透后 0.6 秒内伤害减半，防无限穿）。
 * 技能「钻头」：每 5 秒获得 3 次全功率穿透。 */
(function () {
  PluginManager.registerBall({
    id: 'pierce_ball',
    name: '穿透钻',
    color: '#c77dff',
    desc: '命中不反弹直接穿透，技能充能全功率钻头',
    skillName: '钻头',
    skillInterval: 5,

    onCreate(ball) {
      ball.data.pierce = 0;
      ball.data.full = 0;
    },

    /* 返回 true 表示本次碰撞不反弹 */
    onPierce(ball, brick, world, dmg) {
      ball.data.pierce = 0.6;
      if (ball.data.full > 0) ball.data.full--;
      world.fx.push({ type: 'drill', x: brick.x + brick.w / 2, y: brick.y + brick.h / 2, life: 0.3 });
      return true;
    },

    damageScale(ball, brick, world, dmg) {
      if (ball.data.full > 0) return 1.6;
      if (ball.data.pierce > 0) return 0.5;
      return 1;
    },

    onUpdate(ball, world, dt) {
      if (ball.data.pierce > 0) ball.data.pierce -= dt;
    },

    onSkill(ball, world) {
      ball.data.full = 3;
      world.popText(ball.x, ball.y - 24, '钻头 x3', '#dcb6ff');
    },

    onDrawBadge(ball, world, ctx) {
      if (ball.data.full > 0) {
        ctx.font = 'bold 12px system-ui';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#dcb6ff';
        ctx.fillText('钻头 ' + ball.data.full, ball.x, ball.y - ball.r - 22);
      }
    },
  });
})();
