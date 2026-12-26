/* cube_ball.js — 自立方
 * 特性：每 5 秒蓄力一次，伤害倍率 x1.5（累乘，最高 12 倍）。
 * 命中的砖块会消耗一层蓄力，转化为一次重击。 */
(function () {
  PluginManager.registerBall({
    id: 'cube_ball',
    name: '自立方',
    color: '#d4a017',
    desc: '每5秒蓄力，伤害倍率累乘（上限12倍）',
    skillName: '自立方·蓄力',
    skillInterval: 5,
    charge: 0,

    onCreate(ball) {
      ball.data.charge = 0;
    },

    onSkill(ball, world) {
      ball.data.charge = Math.min(ball.data.charge + 1, 6);
      ball.mult = Math.min(1 * Math.pow(1.5, ball.data.charge), 12);
      world.popText(ball.x, ball.y - 24, '蓄力 x' + ball.mult.toFixed(1), '#ffd76a');
    },

    onHitBrick(ball, brick, world, dmg) {
      if (ball.data.charge > 0) {
        ball.data.charge = Math.max(0, ball.data.charge - 1);
        ball.mult = Math.max(1, Math.pow(1.5, ball.data.charge));
        world.popText(brick.x + brick.w / 2, brick.y, '重击 ' + world.fmt(dmg), '#ffd76a');
      }
    },
  });
})();
