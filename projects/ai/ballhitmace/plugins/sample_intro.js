/* sample_intro.js — 开场画面示例插件
 * 演示：比赛开始前插入一段 2.2 秒的开场动画（深色幕布 + 标题 + 副标语），
 * 期间球静止不动。玩家可在比赛顶栏用 O 键跳过开场。
 * 钩子：introDuration + onIntro。 */
(function () {
  const PM = window.PluginManager;

  PM.registerSystem({
    id: 'sample_intro',
    name: '开场动画',
    desc: '比赛开始前播放 2.2 秒开场画面（可按 O 跳过）',

    introDuration: 2.2,

    onIntro(world, ctx, view, pm) {
      const t = world.introT; /* 开场已播放秒数 */
      const total = pm.introLength(world) || this.introDuration;
      /* 幕布：前 0.4s 淡入，最后 0.5s 淡出 */
      const a = Math.min(1, t / 0.4) * Math.min(1, (total - t) / 0.5);
      ctx.save();
      ctx.fillStyle = 'rgba(18, 16, 14, ' + (0.86 * a).toFixed(3) + ')';
      ctx.fillRect(0, 0, view.w, view.h);
      ctx.globalAlpha = a;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      /* 主标题：轻微上浮入场 */
      const lift = Math.max(0, 0.6 - t) * 30;
      ctx.fillStyle = '#f2c94c';
      ctx.font = '700 ' + Math.round(view.h * 0.11) + 'px "Segoe UI", "Microsoft YaHei", sans-serif';
      ctx.fillText('Ball hit mace', view.w / 2, view.h * 0.42 - lift);
      ctx.fillStyle = '#e8ddc8';
      ctx.font = '600 ' + Math.round(view.h * 0.045) + 'px "Microsoft YaHei", sans-serif';
      const n = world.contenders().length;
      ctx.fillText(n + ' 球竞速 · 先击穿全部砖层抵达终点者胜', view.w / 2, view.h * 0.56 - lift * 0.5);
      /* 进度细线 */
      const p = Math.min(1, t / total);
      ctx.strokeStyle = 'rgba(242,201,76,0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(view.w * 0.36, view.h * 0.66);
      ctx.lineTo(view.w * (0.36 + 0.28 * p), view.h * 0.66);
      ctx.stroke();
      ctx.fillStyle = 'rgba(200,190,170,0.8)';
      ctx.font = '400 ' + Math.round(view.h * 0.026) + 'px "Microsoft YaHei", sans-serif';
      ctx.fillText('按 O 跳过', view.w / 2, view.h * 0.72);
      ctx.restore();
    },
  });
})();
