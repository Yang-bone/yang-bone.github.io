/* renderer.js — 画面渲染
 * 风格对齐参考图：米色底、白底黑框赛道、砖块为整条横带并标注「当前血量(百分比)」，
 * 赛道右侧标注「(砖块)总血量」，左侧标注球名与技能状态，胜利时切深色结算画面。
 * 依赖：BHM.U, BHM.World, BHM.Camera */
(function () {
  const U = window.BHM.U;

  const PAPER = '#f6e3c0';
  const INK = '#12100e';
  const WHITE = '#ffffff';

  class Renderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.dpr = 1;
      this.view = { w: canvas.width, h: canvas.height };
      this.showHud = true;
      this.flash = 0;
    }

    resize(cssW, cssH) {
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.view.w = cssW;
      this.view.h = cssH;
      this.canvas.width = Math.round(cssW * this.dpr);
      this.canvas.height = Math.round(cssH * this.dpr);
      this.canvas.style.width = cssW + 'px';
      this.canvas.style.height = cssH + 'px';
    }

    /* 素材图片缓存：路径 -> Image。加载失败留空，绘制时自动回退纯色球。 */
    loadImage(path) {
      if (typeof Image === 'undefined') return null; /* Node 冒烟环境没有 Image */
      this._imgs = this._imgs || {};
      if (!this._imgs[path]) {
        const im = new Image();
        im.src = path;
        this._imgs[path] = im;
      }
      return this._imgs[path];
    }

    render(world, camera) {
      const ctx = this.ctx;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.fillStyle = PAPER;
      ctx.fillRect(0, 0, this.view.w, this.view.h);

      /* 画风接管钩子：系统插件定义 drawScene 时由它绘制整个场景（如像素扩展）。
         只允许一个插件接管，出错自动退回默认渲染。 */
      let drawnBy = null;
      const PM = window.PluginManager;
      if (PM && PM.systems) {
        for (const s of PM.systems) {
          if (typeof s.drawScene !== 'function' || s.enabled === false) continue;
          try {
            s.drawScene(ctx, world, camera, this);
            drawnBy = s.id;
          } catch (err) {
            console.warn('[系统插件 ' + s.id + '.drawScene] 已退回默认渲染：', err && err.message ? err.message : err);
          }
          break;
        }
      }
      if (!drawnBy) {
        camera.applyTransform(ctx, this.dpr);
        this.drawLanes(ctx, world);
        this.drawBricks(ctx, world);
        this.drawFinish(ctx, world);
        this.drawItems(ctx, world);
        this.drawBalls(ctx, world);
        this.drawFx(ctx, world);
        this.drawTexts(ctx, world);
        this.drawLabels(ctx, world);
      }

      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      /* 屏幕冻结：整幅画面罩一层冰晶蒙层（冰冰冰的屏幕冻结反馈） */
      if (world.frostWorld > 0) this.drawFrostScreen(ctx, world);
      /* 系统插件开场画面：intro 阶段由插件绘制全屏内容 */
      if (world.state === 'lineup') this.drawLineup(ctx, world);
      if (world.state === 'intro') this.drawIntro(ctx, world);
      if (world.state === 'countdown') this.drawCountdown(ctx, world);
      /* 系统插件覆盖层：任何阶段都可以在画面之上追加自定义 UI */
      this.drawPluginOverlay(ctx, world);
      /* 胜利展示：场地画面保留，中央画胜者弹跳舞台 */
      if (world.state === 'ending') this.drawCelebration(ctx, world);
      /* 结果逐渐显示：前 0.6 秒透明度从 0 爬到 1 */
      if (world.state === 'finished') {
        const a = Math.min(1, (world.finishT || 0) / 0.6);
        ctx.save();
        ctx.globalAlpha = a;
        this.drawResult(ctx, world);
        ctx.restore();
      }
    }

    /* ---------- 赛前阵容公示：参赛队伍与球员，最后 0.5 秒淡出 ---------- */
    drawLineup(ctx, world) {
      const total = Math.max(0.001, world.cfg.lineupTime || 2);
      const left = world.lineupLeft;
      const a = Math.min(1, left / 0.5, (total - left) / 0.25 + 0.2);
      const view = this.view;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, a));
      ctx.fillStyle = 'rgba(20,17,13,0.88)';
      ctx.fillRect(0, 0, view.w, view.h);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f2c94c';
      ctx.font = 'bold 30px "Segoe UI", "Microsoft YaHei", sans-serif';
      ctx.fillText('比 赛 阵 容', view.w / 2, 56);
      const balls = world.balls.filter((b) => !b.isShard);
      const grouped = world.teamCount < balls.length;
      const rows = [];
      if (grouped) {
        /* 组队模式：按队伍分组列出 */
        const byTeam = {};
        balls.forEach((b) => { (byTeam[b.team] = byTeam[b.team] || []).push(b); });
        Object.keys(byTeam).forEach((tv) => {
          rows.push({ head: '第 ' + (Number(tv) + 1) + ' 队', color: byTeam[tv][0].color, names: byTeam[tv].map((b) => b.name + '(' + ((b.plugin && b.plugin.skillName) || '无技能') + ')').join('  ·  ') });
        });
      } else {
        balls.forEach((b, i) => rows.push({ head: '赛道 ' + (i + 1), color: b.color, names: b.name + '(' + ((b.plugin && b.plugin.skillName) || '无技能') + ')' }));
      }
      const startY = Math.max(120, view.h / 2 - rows.length * 30);
      rows.forEach((r, i) => {
        const y = startY + i * 62;
        ctx.beginPath();
        ctx.arc(view.w / 2 - 190, y, 11, 0, Math.PI * 2);
        ctx.fillStyle = r.color;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#ffe9b0';
        ctx.stroke();
        ctx.textAlign = 'left';
        ctx.font = 'bold 18px "Segoe UI", "Microsoft YaHei", sans-serif';
        ctx.fillStyle = '#ffe9b0';
        ctx.fillText(r.head, view.w / 2 - 168, y);
        ctx.font = '15px "Segoe UI", "Microsoft YaHei", sans-serif';
        ctx.fillStyle = '#e6d8bd';
        ctx.fillText(r.names, view.w / 2 - 96, y);
        ctx.textAlign = 'center';
      });
      ctx.font = '13px "Segoe UI", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = '#8f8577';
      ctx.fillText(world.cfg.trackName + ' · ' + world.cfg.layers + ' 层 · 先抵达终点者胜', view.w / 2, view.h - 46);
      ctx.restore();
    }

    /* ---------- 胜利展示：胜者球在画面中央弹跳 ---------- */
    drawCelebration(ctx, world) {
      const c = world.celebration;
      const w = world.winner;
      if (!c || !w) return;
      const view = this.view;
      ctx.save();
      const floorY = view.h * 0.86;
      /* 地面阴影随高度缩放 */
      const hRatio = 1 - Math.min(1, (floorY - view.h * c.y) / (view.h * 0.6));
      ctx.fillStyle = 'rgba(18,16,14,' + (0.16 + hRatio * 0.22).toFixed(3) + ')';
      ctx.beginPath();
      ctx.ellipse(view.w / 2, floorY + 10, 40 * (0.5 + hRatio * 0.5), 9, 0, 0, Math.PI * 2);
      ctx.fill();
      const R = 34;
      const px = view.w / 2;
      const py = view.h * c.y;
      const sq = c.squash;
      ctx.translate(px, py);
      ctx.rotate(c.rot);
      ctx.scale(1 + sq * 0.3, 1 - sq * 0.3);
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, Math.PI * 2);
      ctx.fillStyle = w.color;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#ffe9b0';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-R * 0.3, -R * 0.32, R * 0.26, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.fill();
      ctx.restore();
      ctx.textAlign = 'center';
      ctx.font = 'bold 24px "Segoe UI", "Microsoft YaHei", sans-serif';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(18,16,14,0.7)';
      ctx.strokeText(w.name + ' 获胜！', view.w / 2, view.h * 0.14);
      ctx.fillStyle = '#ffe9b0';
      ctx.fillText(w.name + ' 获胜！', view.w / 2, view.h * 0.14);
      ctx.font = '13px "Segoe UI", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = '#b9ac93';
      ctx.fillText('结果即将揭晓 · 按 O 跳过', view.w / 2, view.h * 0.14 + 30);
      ctx.restore();
    }

    /* ---------- 屏幕冻结蒙层 ---------- */
    drawFrostScreen(ctx, world) {
      const view = this.view;
      const a = Math.min(1, world.frostWorld / 1.2) * 0.4;
      ctx.save();
      ctx.fillStyle = 'rgba(159,232,255,' + a.toFixed(3) + ')';
      ctx.fillRect(0, 0, view.w, view.h);
      /* 冰裂纹：从四角放射的白线 */
      ctx.strokeStyle = 'rgba(255,255,255,' + (a * 1.6).toFixed(3) + ')';
      ctx.lineWidth = 2;
      const seedN = Math.floor(world.time * 2) % 3;
      for (let i = 0; i < 7; i++) {
        const x0 = i % 2 === 0 ? 0 : view.w;
        const y0 = i < 4 ? 0 : view.h;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        let cx = x0, cy = y0;
        for (let s = 0; s < 4; s++) {
          cx += (view.w / 2 - x0) / 4 + ((i * 37 + s * 53 + seedN * 11) % 60) - 30;
          cy += (view.h / 2 - y0) / 4 + ((i * 29 + s * 41 + seedN * 7) % 46) - 23;
          ctx.lineTo(cx, cy);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    /* 开场阶段：分发所有系统插件的 onIntro（单插件出错只跳过它自己） */
    drawIntro(ctx, world) {
      const PM = window.PluginManager;
      if (!PM || !PM.systems || !PM.systems.length) return;
      for (const s of PM.systems) {
        if (typeof s.onIntro !== 'function') continue;
        try {
          s.onIntro(world, ctx, this.view, PM);
        } catch (err) {
          console.warn('[系统插件 ' + s.id + '.onIntro] 已跳过：', err && err.message ? err.message : err);
        }
      }
    }

    /* 覆盖层：分发所有系统插件的 onOverlay */
    drawPluginOverlay(ctx, world) {
      const PM = window.PluginManager;
      if (!PM || !PM.systems || !PM.systems.length) return;
      let has = false;
      for (const s of PM.systems) if (typeof s.onOverlay === 'function') has = true;
      if (!has) return;
      ctx.save();
      for (const s of PM.systems) {
        if (typeof s.onOverlay !== 'function') continue;
        try {
          s.onOverlay(world, ctx, this.view, PM);
        } catch (err) {
          console.warn('[系统插件 ' + s.id + '.onOverlay] 已跳过：', err && err.message ? err.message : err);
        }
      }
      ctx.restore();
    }

    /* ---------- 赛道底板 ---------- */
    drawLanes(ctx, world) {
      const c = world.cfg;
      for (let t = 0; t < world.trackCount; t++) {
        const x = world.laneX(t);
        /* 与物理天花板同值：白框顶边 = spawnTop，球永远不会出现在框外 */
        const top = world.laneTopY();
        const h = world.finishY - top + c.finishPad * 0.5;
        ctx.fillStyle = WHITE;
        ctx.fillRect(x, top, c.trackW, h);
        ctx.lineWidth = 3;
        ctx.strokeStyle = INK;
        ctx.strokeRect(x, top, c.trackW, h);
      }
    }

    /* ---------- 砖块（整条横带 + 血量文字） ---------- */
    drawBricks(ctx, world) {
      const c = world.cfg;
      for (let t = 0; t < world.trackCount; t++) {
        const stats = world.layerStats(t);
        for (let l = 0; l < c.layers; l++) {
          const s = stats[l];
          const y = world.fieldTop + l * (c.brickH + c.brickGap);
          const x = world.laneX(t);
          if (s.ratio <= 0) {
            ctx.save();
            ctx.globalAlpha = 0.18;
            ctx.setLineDash([6, 6]);
            ctx.strokeStyle = INK;
            ctx.lineWidth = 1;
            ctx.strokeRect(x + 2, y, c.trackW - 4, c.brickH);
            ctx.restore();
            continue;
          }
          /* 逐个砖块绘制，支持移动/缩小 */
          const row = world.bricks.filter((b) => b.track === t && b.layer === l);
          for (const b of row) {
            if (!b.active) continue;
            ctx.fillStyle = U.hpColor(b.hp / b.maxHp);
            ctx.fillRect(b.x, b.y, b.w, b.h);
            if (b.hitFlash > 0) {
              ctx.fillStyle = 'rgba(255,255,255,' + (b.hitFlash / 0.12) * 0.7 + ')';
              ctx.fillRect(b.x, b.y, b.w, b.h);
            }
            if (b.brittle > 0) {
              ctx.strokeStyle = 'rgba(127,240,234,0.9)';
              ctx.lineWidth = 2;
              ctx.strokeRect(b.x, b.y, b.w, b.h);
            }
            /* 锁血冰壳：淡蓝半透覆盖 + 冰晶描边，一眼看出打不动 */
            if (b.frozen > 0) {
              ctx.fillStyle = 'rgba(159,232,255,0.45)';
              ctx.fillRect(b.x, b.y, b.w, b.h);
              ctx.strokeStyle = 'rgba(255,255,255,0.85)';
              ctx.lineWidth = 2;
              ctx.strokeRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2);
              ctx.beginPath();
              for (let k = 1; k <= 3; k++) {
                const ix = b.x + (b.w * k) / 4;
                ctx.moveTo(ix, b.y + 3);
                ctx.lineTo(ix, b.y + b.h - 3);
              }
              ctx.stroke();
            }
          }
          /* 整条边框 */
          ctx.strokeStyle = INK;
          ctx.lineWidth = 2.5;
          ctx.strokeRect(x + 1, y, c.trackW - 2, c.brickH);
          /* 血量文字 */
          ctx.fillStyle = INK;
          ctx.font = 'bold ' + Math.round(c.brickH * 0.62) + 'px "Segoe UI", system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(U.fmt(s.hp) + '(' + U.pct(s.hp, s.max) + ')', x + c.trackW / 2, y + c.brickH / 2 + 1);
        }
      }
    }

    drawFinish(ctx, world) {
      const c = world.cfg;
      for (let t = 0; t < world.trackCount; t++) {
        const x = world.laneX(t);
        const y = world.finishY;
        ctx.save();
        ctx.setLineDash([10, 8]);
        ctx.strokeStyle = '#b4483a';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + c.trackW, y);
        ctx.stroke();
        ctx.restore();
        ctx.fillStyle = '#8d6b4a';
        ctx.font = 'bold 13px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText('终点线 · 第 ' + (c.layers + 1) + ' 层底', x + c.trackW / 2, y + 8);
      }
    }

    /* ---------- 球 ---------- */
    drawBalls(ctx, world) {
      /* 克隆体尾影：每个都是球在某一刻的快照，只做淡出（Scratch 克隆语义）。
         先画克隆体再画本体，本体压在最上层。 */
      for (const g of world.ghosts) {
        const a = Math.max(0, g.life / g.max);
        ctx.save();
        ctx.globalAlpha = a * 0.38;
        ctx.beginPath();
        ctx.arc(g.x, g.y, g.r * (0.55 + 0.45 * a), 0, Math.PI * 2);
        ctx.fillStyle = g.color;
        ctx.fill();
        ctx.restore();
      }
      /* 从天而降的冰（冰冰冰音效连击召唤）：带旋转下落的冰晶 */
      for (const s of world.skulls || []) {
        if (!s.active) continue;
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(s.rot);
        ctx.fillStyle = 'rgba(190,235,255,0.92)';
        ctx.strokeStyle = '#2e8bb8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, -12);
        ctx.lineTo(9, 6);
        ctx.lineTo(0, 12);
        ctx.lineTo(-9, 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      for (const ball of world.balls) {
        if (!ball.active) continue;
        ctx.save();
        if (ball.isShard) ctx.globalAlpha = 0.75;
        const img = ball.plugin && ball.plugin.image ? this.loadImage(ball.plugin.image) : null;
        if (img && img.complete && img.naturalWidth > 0) {
          /* 素材贴图球：圆形裁剪绘制，素材缺失自动回退纯色圆 */
          ctx.beginPath();
          ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
          ctx.closePath();
          ctx.save();
          ctx.clip();
          ctx.drawImage(img, ball.x - ball.r, ball.y - ball.r, ball.r * 2, ball.r * 2);
          ctx.restore();
          ctx.beginPath();
          ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(159,222,255,0.18)';
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
          ctx.fillStyle = ball.color;
          ctx.fill();
        }
        ctx.lineWidth = 2;
        ctx.strokeStyle = INK;
        ctx.beginPath();
        ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
        ctx.stroke();
        /* 高光 */
        ctx.beginPath();
        ctx.arc(ball.x - ball.r * 0.3, ball.y - ball.r * 0.32, ball.r * 0.28, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.fill();
        ctx.restore();

        /* 被冻结的球：整体罩冰壳 + 冰晶描边 */
        if (ball.frozen > 0) {
          ctx.save();
          ctx.fillStyle = 'rgba(159,232,255,0.5)';
          ctx.beginPath();
          ctx.arc(ball.x, ball.y, ball.r + 3, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.9)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(ball.x, ball.y, ball.r + 3, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        if (ball.invuln > 0) {
          ctx.beginPath();
          ctx.arc(ball.x, ball.y, ball.r + 4, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(255,90,90,0.8)';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        /* 速度矢量：黑箭头=合速度，红横=水平分量 vx，蓝竖=垂直分量 vy。
           撞左右墙时红线会反向，撞上下时蓝线反向——侧墙判定是否生效一眼可辨。
           长度比例由顶栏滑杆控制（cfg.vectorScale，2~30）。 */
        if (world.cfg.rules.showVectors && !(ball.frozen > 0)) {
          const sp = Math.hypot(ball.vx, ball.vy);
          if (sp > 1) {
            const k = (U.clamp(world.cfg.vectorScale || 9, 2, 30) / 100);
            const cap = 26 + k * 620;
            const ux = ball.vx / sp, uy = ball.vy / sp;
            const len = Math.min(cap * 1.15, ball.r + 4 + sp * k * 1.15);
            const x2 = ball.x + ux * len, y2 = ball.y + uy * len;
            ctx.save();
            ctx.lineWidth = 2;
            ctx.strokeStyle = 'rgba(46,110,180,0.95)';
            ctx.beginPath();
            ctx.moveTo(ball.x, ball.y);
            ctx.lineTo(ball.x, ball.y + U.clamp(ball.vy * k, -cap, cap));
            ctx.stroke();
            ctx.strokeStyle = 'rgba(180,72,58,0.95)';
            ctx.beginPath();
            ctx.moveTo(ball.x, ball.y);
            ctx.lineTo(ball.x + U.clamp(ball.vx * k, -cap, cap), ball.y);
            ctx.stroke();
            ctx.strokeStyle = 'rgba(20,16,12,0.8)';
            ctx.beginPath();
            ctx.moveTo(ball.x + ux * (ball.r + 1), ball.y + uy * (ball.r + 1));
            ctx.lineTo(x2, y2);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(x2, y2);
            ctx.lineTo(x2 - ux * 7 - uy * 4.5, y2 - uy * 7 + ux * 4.5);
            ctx.lineTo(x2 - ux * 7 + uy * 4.5, y2 - uy * 7 - ux * 4.5);
            ctx.closePath();
            ctx.fillStyle = 'rgba(20,16,12,0.8)';
            ctx.fill();
            ctx.restore();
          }
        }
        if (ball.plugin && ball.plugin.onDrawBadge) {
          try {
            ball.plugin.onDrawBadge(ball, world, ctx);
          } catch (e) {
            /* 插件绘制异常不影响主循环 */
          }
        }
      }
    }

    /* ---------- 道具 ---------- */
    drawItems(ctx, world) {
      const ICON = { dmg: '伤', speed: '速', skill: '技', heal: '愈' };
      const COL = { dmg: '#ff8a3d', speed: '#5ec8ff', skill: '#c77dff', heal: '#9be7a5' };
      for (const it of world.items) {
        ctx.save();
        ctx.translate(it.x, it.y);
        ctx.rotate(Math.sin(it.spin) * 0.3);
        ctx.fillStyle = COL[it.kind] || '#fff';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, it.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = INK;
        ctx.font = 'bold 12px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(ICON[it.kind] || '?', 0, 1);
        ctx.restore();
      }
    }

    /* ---------- 特效 ---------- */
    drawFx(ctx, world) {
      for (const f of world.fx) {
        const k = Math.max(0, f.life);
        if (f.type === 'break') {
          ctx.save();
          ctx.globalAlpha = Math.min(1, k * 2);
          ctx.strokeStyle = f.color || '#fff';
          ctx.lineWidth = 2;
          const r = (0.5 - k) * 90;
          ctx.strokeRect(f.x - f.w / 2 - r * 0.4, f.y - f.h / 2 - r * 0.4, f.w + r * 0.8, f.h + r * 0.8);
          ctx.restore();
        } else if (f.type === 'boom') {
          ctx.save();
          ctx.globalAlpha = Math.min(1, k * 2);
          const rr = f.r * (1 - k / 0.5) * 1.1;
          const g = ctx.createRadialGradient(f.x, f.y, Math.max(1, rr * 0.2), f.x, f.y, Math.max(2, rr));
          g.addColorStop(0, 'rgba(255,220,150,0.95)');
          g.addColorStop(0.6, 'rgba(255,140,60,0.55)');
          g.addColorStop(1, 'rgba(255,80,20,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(f.x, f.y, Math.max(2, rr), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else if (f.type === 'frost') {
          ctx.save();
          ctx.globalAlpha = Math.min(1, k * 2.4);
          ctx.strokeStyle = f.color || '#9fe8ff';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r * (1 - k * 0.6), 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        } else if (f.type === 'bolt') {
          ctx.save();
          ctx.globalAlpha = Math.min(1, k * 3.4);
          ctx.strokeStyle = '#fff36b';
          ctx.lineWidth = 3;
          ctx.beginPath();
          for (let i = 0; i < f.pts.length; i++) {
            const p = f.pts[i];
            if (i === 0) ctx.moveTo(p.x, p.y);
            else {
              const q = f.pts[i - 1];
              const mx = (p.x + q.x) / 2 + (Math.random() * 12 - 6);
              const my = (p.y + q.y) / 2;
              ctx.lineTo(mx, my);
              ctx.lineTo(p.x, p.y);
            }
          }
          ctx.stroke();
          ctx.restore();
        } else if (f.type === 'drill') {
          ctx.save();
          ctx.globalAlpha = Math.min(1, k * 3);
          ctx.fillStyle = f.color || '#dcb6ff';
          ctx.beginPath();
          ctx.arc(f.x, f.y, 6 * (1 - k * 1.2), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else if (f.type === 'ring') {
          ctx.save();
          ctx.globalAlpha = Math.min(1, k * 2);
          ctx.strokeStyle = f.color || '#fff';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r * (1 - k / 0.5), 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    drawTexts(ctx, world) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const t of world.texts) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, t.life * 1.6);
        ctx.font = 'bold ' + (t.size || 12) + 'px "Segoe UI", system-ui, sans-serif';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(18,16,14,0.85)';
        ctx.strokeText(t.text, t.x, t.y);
        ctx.fillStyle = t.color || '#fff';
        ctx.fillText(t.text, t.x, t.y);
        ctx.restore();
      }
    }

    /* ---------- 赛道标注：全部写在本赛道出生区（白框内左侧），左对齐。
       此前球名等文字悬在赛道上沿之外/两条赛道间隙，跟随镜头下正好挡砖块。 ---------- */
    drawLabels(ctx, world) {
      const c = world.cfg;
      ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'left';
      for (let t = 0; t < world.trackCount; t++) {
        const x = world.laneX(t);
        const mates = world.balls.filter((b) => b.track === t && !b.isShard);
        if (!mates.length) continue;
        const hp = world.trackHp(t);
        const lx = x + 8;
        let ly = world.laneTopY() + 16;
        const maxW = c.trackW - 16;
        /* 行1：赛道内全部球名（组队时每段用各自颜色） */
        ctx.font = 'bold 15px "Segoe UI", system-ui, sans-serif';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        let cx = lx;
        for (let mi = 0; mi < mates.length; mi++) {
          const label = mates[mi].name + (mi < mates.length - 1 ? ' · ' : '');
          if (ctx.measureText(label).width + (cx - lx) > maxW) break;
          ctx.strokeText(label, cx, ly);
          ctx.fillStyle = mates[mi].color;
          ctx.fillText(label, cx, ly);
          cx += ctx.measureText(label).width;
        }
        ctx.fillStyle = '#2b2b2b';
        ctx.font = 'bold 13px "Segoe UI", system-ui, sans-serif';
        ly += 17;
        if (mates.length === 1) {
          /* 行2：技能与冷却 */
          const ball = mates[0];
          const second = ball.plugin && ball.plugin.skillName ? ball.plugin.skillName : '无技能';
          const detail = ball.plugin && ball.plugin.skillInterval > 0
            ? '冷却 ' + Math.max(0, ball.plugin.skillInterval - ball.skillTimer).toFixed(1) + 's'
            : '持续生效';
          ctx.fillText(second + '：' + detail, lx, ly);
          if (c.rules.ballDamage) {
            ly += 16;
            ctx.fillStyle = ball.hp / ball.maxHp > 0.35 ? '#2b2b2b' : '#c0392b';
            ctx.fillText('耐久 ' + Math.ceil(ball.hp) + '/' + ball.maxHp + '  倍率 x' + ball.mult.toFixed(2) + (ball.combo > 1 ? '  连击 ' + ball.combo : ''), lx, ly);
          }
        } else {
          /* 多人/组队：合并展示 */
          const ready = mates.filter((b) => b.plugin && b.plugin.skillInterval > 0).length;
          ctx.fillText('同轨 ' + mates.length + ' 球' + (ready ? ' · ' + ready + ' 个有主动技能' : ''), lx, ly);
          if (c.rules.ballDamage) {
            ly += 16;
            const avg = mates.reduce((s, b) => s + b.hp / b.maxHp, 0) / mates.length;
            ctx.fillStyle = avg > 0.35 ? '#2b2b2b' : '#c0392b';
            ctx.fillText('平均耐久 ' + Math.round(avg * 100) + '%', lx, ly);
          }
        }
        /* 行末：(砖块)总血量——同样放在出生区左侧，不再写右侧间隙 */
        ly += 17;
        ctx.fillStyle = '#2b2b2b';
        ctx.fillText('(砖块)总血量：' + U.fmt(hp.hp) + '  ' + U.pct(hp.hp, hp.max), lx, ly);
      }
    }

    /* ---------- 倒计时 ---------- */
    drawCountdown(ctx, world) {
      const n = Math.ceil(world.countdownLeft);
      ctx.fillStyle = 'rgba(20,16,12,0.45)';
      ctx.fillRect(0, 0, this.view.w, this.view.h);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 96px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#ffe9b0';
      ctx.fillText(n > 0 ? String(n) : 'GO', this.view.w / 2, this.view.h / 2);
      ctx.font = 'bold 18px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#fff';
      ctx.fillText(world.cfg.trackName + ' · 准备就绪', this.view.w / 2, this.view.h / 2 + 74);
    }

    /* ---------- 结算画面（对齐最后一张参考图：深色底 + 大字） ---------- */
    drawResult(ctx, world) {
      const w = world.winner;
      if (!w) return;
      ctx.fillStyle = 'rgba(26,22,18,0.93)';
      ctx.fillRect(0, 0, this.view.w, this.view.h);

      const cx = this.view.w / 2;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      ctx.font = 'bold 26px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#c9bda6';
      ctx.fillText('比 赛 结 束', cx, 52);

      /* 冠军球 */
      ctx.beginPath();
      ctx.arc(cx, 118, 26, 0, Math.PI * 2);
      ctx.fillStyle = w.color;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#ffe9b0';
      ctx.stroke();

      ctx.font = 'bold 44px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#ffe9b0';
      ctx.fillText(w.name, cx, 178);

      ctx.font = 'bold 20px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#e6d8bd';
      const reasonText = { reach: '率先抵达终点层', destroy: '对手被击碎消灭', last: '对手全部出局', timeout: '时间到 · 进度领先' }[world.finishReason] || '获胜';
      ctx.fillText(reasonText, cx, 210);

      /* 数据面板 */
      const rows = [
        ['总伤害', U.fmt(w.damageDealt)],
        ['命中次数', String(w.hits)],
        ['最高连击', String(w.maxCombo || w.combo || 0)],
        ['技能释放', String(w.skillUses)],
        ['剩余耐久', Math.ceil(w.hp) + ' / ' + w.maxHp],
        ['用时', world.time.toFixed(2) + ' s'],
      ];
      const panelW = 320, panelH = rows.length * 30 + 26;
      const py = 250;
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(cx - panelW / 2, py, panelW, panelH);
      ctx.strokeStyle = 'rgba(255,233,176,0.35)';
      ctx.lineWidth = 1;
      ctx.strokeRect(cx - panelW / 2, py, panelW, panelH);
      ctx.font = 'bold 15px "Segoe UI", system-ui, sans-serif';
      rows.forEach((r, i) => {
        const y = py + 26 + i * 30;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#b9ac93';
        ctx.fillText(r[0], cx - panelW / 2 + 18, y);
        ctx.textAlign = 'right';
        ctx.fillStyle = '#fff';
        ctx.fillText(r[1], cx + panelW / 2 - 18, y);
      });

      /* 队友共同获胜名单 + 对手淘汰 */
      const mates = world.teammates || [];
      const loser = world.loser || null;
      if (mates.length) {
        ctx.textAlign = 'center';
        ctx.font = 'bold 15px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = '#9be7a5';
        ctx.fillText('同队获胜：' + mates.map((m) => m.name).join(' · '), cx, py + panelH + 30);
      }
      if (loser) {
        ctx.textAlign = 'center';
        ctx.font = 'bold 16px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = '#8f8577';
        ctx.fillText('淘汰：' + loser.name + '  ·  总伤害 ' + U.fmt(loser.damageDealt), cx, py + panelH + (mates.length ? 54 : 30));
      }
    }
  }

  window.BHM.Renderer = Renderer;
})();
