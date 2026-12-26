/* exponent_ball.js — 指数阶乘
 * 特性：伤害随时间指数成长，倍率 = 2^(t/8)，上限 1e12 倍。
 * 越拖后期越猛，但前期偏弱。 */
(function () {
  PluginManager.registerBall({
    id: 'exponent_ball',
    name: '指数阶乘',
    color: '#4a90d9',
    desc: '每8秒伤害翻倍（上限1e12倍）',
    skillName: '指数成长',
    skillInterval: 0,
    growthBase: 2,
    growthPeriod: 8,

    onCreate(ball) {
      ball.data.t = 0;
    },

    onUpdate(ball, world, dt) {
      ball.data.t += dt;
      const m = Math.pow(2, ball.data.t / 8);
      ball.mult = Math.min(m, 1e12);
    },

    onSkill(ball, world) {},
  });
})();
