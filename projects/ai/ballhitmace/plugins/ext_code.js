/* ext_code.js — 代码扩展（画风 + 特性 + 特效 + 玩法）
 * 概念：把比赛变成一场"编译"。赛道是编辑器，每层砖块是一行代码（带行号与语法高亮），
 *       击碎砖块 = 修掉一个 bug，编译进度条上涨；编译满 100% 触发 Build Success——
 *       全场砖块受一次等量代码冲击波伤害，并累计一次成功构建（存本机）。
 * 特性：onBoot 里用 PluginManager.addBall 动态注册「编译器球」——完全由扩展代码新增的球，
 *       大厅技能下拉会自动出现它：命中积攒编译、技能「强制提交」直接 +15% 编译进度。
 * 钩子：onLobby（开关+构建统计）/ onBoot（动态加球）/ onStart（重置进度）/
 *       onUpdate（击碎→编译进度）/ drawScene（终端画风接管）/ onOverlay（IDE 状态栏）。 */
(function () {
  const PM = window.PluginManager;
  const KEY_ON = 'bhm_ext_code_on';
  const KEY_BUILDS = 'bhm_ext_code_builds';

  const CODE_LINES = [
    'const race = new BallHitMace();', 'for (let i = 0; i < hp; i--) {', 'if (ball.y >= finishY) return WIN;',
    'await compile(track, { seed });', 'function destroy(brick) { brick.hp = 0; }', 'class Physics extends Engine {}',
    'while (!winner) { step(dt); }', 'export default function play() {', 'try { hit(brick) } catch (e) { pierce }',
    'let combo = hits.map(h => h * 2);', 'race.on("finish", report);', 'debugger; // 修好我',
    'npm run build --release', 'git commit -m "feat: break bricks"', 'assert(ball.hp > 0, "球阵亡");',
    'return [...bricks.filter(alive)];', 'const winner = balls.reduce(max);', 'delete brick.wall /* TODO */;',
  ];
  const KW = /\b(const|let|for|if|while|return|function|class|await|async|new|try|catch|export|default|delete|assert|debugger)\b/g;

  const builds = () => { try { return parseInt(localStorage.getItem(KEY_BUILDS) || '0', 10) || 0; } catch (e) { return 0; } };

  const ext = {
    id: 'ext_code',
    name: '代码扩展',
    desc: '终端画风 + 击碎即修 bug + 编译进度与 Build Success',
    enabled: localStorage.getItem(KEY_ON) === '1',
    progress: 0,

    onBoot(api) {
      /* 万物皆 JS：扩展代码直接新增一个球，大厅下拉即刻可用 */
      if (!api.get('compiler_ball')) {
        api.addBall({
          id: 'compiler_ball',
          name: '编译器球',
          color: '#57d67d',
          desc: '命中修 bug 攒编译，技能强制提交 +15% 编译',
          skillName: '强制提交',
          skillInterval: 6,
          onCreate(ball) { ball.data.fix = 0; },
          onHitBrick(ball, brick, world) {
            ball.data.fix++;
            if (ball.data.fix >= 6) {
              ball.data.fix = 0;
              const ext = window.PluginManager.getSystem('ext_code');
              if (ext && ext.enabled) ext.addProgress(world, 4);
              world.popText(ball.x, ball.y - 28, 'git push', '#57d67d');
            }
          },
          onSkill(ball, world) {
            const ext = window.PluginManager.getSystem('ext_code');
            if (ext && ext.enabled) ext.addProgress(world, 15);
            world.popText(ball.x, ball.y - 30, 'commit +15%', '#8effb0');
            world.fx.push({ type: 'ring', x: ball.x, y: ball.y, life: 0.5, r: ball.r * 3, color: '#57d67d' });
          },
        });
      }
    },

    onLobby(root, Lobby, pm) {
      if (!root) return;
      const box = document.createElement('div');
      box.className = 'panel';
      const h = document.createElement('h2');
      h.className = 'panel-title';
      h.textContent = '扩展 · 代码编译';
      box.appendChild(h);
      const lab = document.createElement('label');
      lab.className = 'check';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = ext.enabled;
      cb.addEventListener('change', function () {
        ext.enabled = cb.checked;
        try { localStorage.setItem(KEY_ON, cb.checked ? '1' : '0'); } catch (e) { /* 忽略 */ }
        paint();
      });
      lab.appendChild(cb);
      lab.appendChild(document.createTextNode(' 终端画风接管画面，启用「编译玩法」'));
      box.appendChild(lab);
      const info = document.createElement('p');
      info.className = 'hint';
      box.appendChild(info);
      const paint = function () {
        info.textContent = '历史成功构建：' + builds() + ' 次 · 击碎砖块修 bug，编译 100% 触发全场冲击波。技能下拉里新增了「编译器球」。';
      };
      paint();
      root.appendChild(box);
      ext._paint = paint;
    },

    onStart(cfg, entries, opts, pm) {
      ext.progress = 0;
      ext._alive = null; /* 跨局重置存活砖计数，避免上一局残值误触发编译进度 */
      return true;
    },

    /* 编译进度入口：扩展自身与其他球插件（编译器球）都通过它加进度 */
    addProgress(world, pct) {
      if (!this.enabled) return;
      this.progress = Math.min(100, this.progress + pct);
      if (this.progress >= 100) this.buildSuccess(world);
    },

    buildSuccess(world) {
      this.progress = 0;
      let n = builds() + 1;
      try { localStorage.setItem(KEY_BUILDS, String(n)); } catch (e) { n = this._localBuilds = (this._localBuilds || 0) + 1; }
      if (this._paint) this._paint();
      world.popText(world.width / 2, world.fieldTop - 20, 'BUILD SUCCESS #' + n, '#57d67d');
      /* 冲击波：全场所有赛道当前层及下一层砖块吃一发伤害 */
      for (const b of world.bricks) {
        if (!b.active) continue;
        if (b.layer <= 2) world.damageBrick(b, 999999, null, false);
      }
      world.shake(8, 0.3);
      world.fx.push({ type: 'ring', x: world.width / 2, y: world.fieldTop, life: 0.6, r: world.width, color: '#57d67d' });
    },

    onUpdate(world, dt, pm) {
      if (!ext.enabled) return;
      const alive = world.bricks.reduce((s, b) => s + (b.active ? 1 : 0), 0);
      if (ext._alive != null && alive < ext._alive) ext.addProgress(world, (ext._alive - alive) * 1.5);
      ext._alive = alive;
      /* 存活球也缓缓贡献进度（模拟持续编译） */
      ext.addProgress(world, dt * 1.2 * world.contenders().filter((b) => b.active).length);
    },

    /* 终端画风：黑底 + 代码行砖块 + 行号 + 语法高亮 */
    drawScene(ctx, world, camera, renderer) {
      const dpr = renderer.dpr;
      /* 全屏终端底色（世界坐标大矩形） */
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#0d1117';
      ctx.fillRect(0, 0, renderer.view.w, renderer.view.h);
      camera.applyTransform(ctx, dpr);
      const c = world.cfg;

      /* 视口裁剪：只画相机周围的赛道与砖块 */
      const pad = 900 / camera.zoom;
      const vx0 = camera.x - pad, vx1 = camera.x + pad;
      const vy0 = camera.y - pad, vy1 = camera.y + pad;

      for (let t = 0; t < world.trackCount; t++) {
        const x = world.laneX(t);
        if (x + c.trackW < vx0 || x > vx1) continue;
        const top = world.laneTopY();
        const hh = world.finishY - top + c.finishPad * 0.5;
        ctx.fillStyle = '#10161d';
        ctx.fillRect(x, top, c.trackW, hh);
        ctx.strokeStyle = '#2f81f7';
        ctx.lineWidth = 2;
        ctx.strokeRect(x, top, c.trackW, hh);
      }

      for (const b of world.bricks) {
        if (!b.active) continue;
        if (b.x + b.w < vx0 || b.x > vx1 || b.y + b.h < vy0 || b.y > vy1) continue;
        const ratio = b.maxHp > 0 ? b.hp / b.maxHp : 0;
        /* 编辑器行背景：血量越低行越暗红 */
        ctx.fillStyle = b.hp <= 0 ? '#000' : 'rgba(48,24,24,' + (0.9 - ratio * 0.55).toFixed(2) + ')';
        ctx.fillRect(b.x, b.y, b.w, b.h);
        /* 行号 */
        ctx.fillStyle = '#5c6370';
        ctx.font = '11px "Consolas", monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(b.layer + 1).padStart(2, '0'), b.x + 3, b.y + b.h / 2);
        /* 代码文字（同层同文字，语法高亮着色） */
        const line = CODE_LINES[(b.layer * 3 + b.track) % CODE_LINES.length];
        ctx.font = Math.min(c.brickH * 0.52, 13) + 'px "Consolas", monospace';
        ctx.fillStyle = ratio > 0.25 ? '#8bd450' : '#e05a5a';
        const clipped = ctx.measureText(line).width > b.w - 26;
        ctx.fillText(clipped ? line.slice(0, Math.floor((b.w - 26) / (c.brickH * 0.28))) + '…' : line, b.x + 22, b.y + b.h / 2);
        /* 行尾血量注释 */
        ctx.textAlign = 'right';
        ctx.fillStyle = '#d19a66';
        ctx.font = '11px "Consolas", monospace';
        ctx.fillText('// ' + window.BHM.U.fmt(b.hp), b.x + b.w - 4, b.y + b.h / 2);
        ctx.textAlign = 'left';
        if (b.hitFlash > 0) {
          ctx.fillStyle = 'rgba(255,255,255,' + (b.hitFlash / 0.12 * 0.5).toFixed(2) + ')';
          ctx.fillRect(b.x, b.y, b.w, b.h);
        }
        if (b.brittle > 0) {
          ctx.strokeStyle = 'rgba(127,240,234,0.8)';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(b.x, b.y, b.w, b.h);
        }
      }

      /* 球：终端光标块风格 */
      for (const ball of world.balls) {
        if (!ball.active) continue;
        ctx.fillStyle = ball.color;
        ctx.fillRect(ball.x - ball.r, ball.y - ball.r, ball.r * 2, ball.r * 2);
        ctx.strokeStyle = '#0d1117';
        ctx.lineWidth = 2;
        ctx.strokeRect(ball.x - ball.r, ball.y - ball.r, ball.r * 2, ball.r * 2);
      }

      for (const g of world.ghosts) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, g.life / g.max) * 0.3;
        ctx.fillStyle = g.color;
        ctx.fillRect(g.x - g.r * 0.7, g.y - g.r * 0.7, g.r * 1.4, g.r * 1.4);
        ctx.restore();
      }

      /* 终点：绿色 OK 光标带 */
      ctx.fillStyle = '#238636';
      ctx.font = 'bold 12px "Consolas", monospace';
      for (let t = 0; t < world.trackCount; t++) {
        const x = world.laneX(t);
        if (x + c.trackW < vx0 || x > vx1) continue;
        ctx.fillRect(x, world.finishY - 2, c.trackW, 4);
        ctx.fillText('// exit(0) — finish', x + 6, world.finishY + 14);
      }

      renderer.drawItems(ctx, world);
      renderer.drawFx(ctx, world);
      renderer.drawTexts(ctx, world);
      renderer.drawLabels(ctx, world);
    },

    /* IDE 状态栏：编译进度 + 光标闪烁 */
    onOverlay(world, ctx, view, pm) {
      if (!ext.enabled || world.state === 'intro') return;
      ctx.save();
      const barH = 22, w = Math.min(420, view.w - 32), x = 12, y = view.h - barH - 10;
      ctx.fillStyle = 'rgba(13,17,23,0.9)';
      ctx.fillRect(x, y, w, barH);
      ctx.strokeStyle = '#2f81f7';
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, w, barH);
      ctx.font = '12px "Consolas", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#8bd450';
      const p = Math.floor(ext.progress);
      const cells = Math.round((w - 130) / 7);
      const lit = Math.round(cells * ext.progress / 100);
      let bar = '';
      for (let i = 0; i < cells; i++) bar += i < lit ? '▓' : '░';
      ctx.fillText('COMPILE ' + bar + ' ' + p + '%', x + 8, y + barH / 2 + 1);
      /* 光标闪烁 */
      if (Math.floor(world.time * 2) % 2 === 0) {
        ctx.fillStyle = '#57d67d';
        ctx.fillRect(x + w - 14, y + 5, 7, 12);
      }
      ctx.fillStyle = '#5c6370';
      ctx.textAlign = 'right';
      ctx.fillText('builds: ' + builds(), x + w - 20, y + barH / 2 + 1);
      ctx.restore();
    },

    onFinish(result, pm) {
      if (ext._paint) ext._paint();
    },
  };
  PM.registerSystem(ext);
})();
