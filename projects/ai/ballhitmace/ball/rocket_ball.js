/* rocket_ball.js — 火箭球
 * 特性：速度随时间线性提升（每 4 秒 +8%，上限 2.6 倍），但伤害倍率固定 1。
 * 技能「推进」：3 秒内速度翻倍并免疫一次砖块反弹方向干扰。 */
(function () {
  PluginManager.registerBall({
    id: 'rocket_ball',
    name: '火箭球',
    color: '#ff5d5d',
    desc: '速度越跑越快，技能短时极速冲刺',
    skillName: '推进',
    skillInterval: 8,

    onCreate(ball) {
      ball.data.boost = 0;
      ball.data.t = 0;
      ball.speedScale = 1;
    },

    onUpdate(ball, world, dt) {
      ball.data.t += dt;
      let s = Math.min(1 + (ball.data.t / 4) * 0.08, 2.6);
      if (ball.data.boost > 0) {
        ball.data.boost -= dt;
        s *= 2;
      }
      ball.speedScale = s;
    },

    /* 火箭球不吃倍率成长 */
    damageScale(ball, brick, world, dmg) {
      return ball.data.boost > 0 ? 1.5 : 1;
    },

    onSkill(ball, world) {
      ball.data.boost = 3;
      world.popText(ball.x, ball.y - 26, '推进！', '#ff9a9a');
    },

    onDrawBadge(ball, world, ctx) {
      if (ball.data.boost > 0) {
        ctx.font = 'bold 12px system-ui';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ff9a9a';
        ctx.fillText('极速', ball.x, ball.y - ball.r - 22);
      }
    },
  });
})();
