/* ext_pixel.js — 像素扩展（画风 + 特性 + 特效 + 玩法）
 * 画风：接管场景渲染（drawScene），8 像素网格重绘赛道/砖块/球/道具/终点旗，
 *       附带 CRT 扫描线覆盖层；血量以“像素格血条”消耗，颜色做 8 档量化。
 * 玩法：击碎砖块掉落像素金币，金币累计存本机；攒满 120 枚解锁「金砖模式」
 *       ——金砖更脆（血量 -15%）但每块再多掉 1 金币，形成滚雪球收藏线。
 * 大厅有开关与金币面板。与默认米纸画风互斥（本扩展接管时默认场景不绘制）。 */
(function () {
  const PM = window.PluginManager;
  const KEY_ON = 'bhm_ext_pixel_on';
  const KEY_COIN = 'bhm_ext_pixel_coin';
  const PX = 4; /* 世界像素格边长 */
  const GOLD_UNLOCK = 120;

  const coins = () => { try { return parseInt(localStorage.getItem(KEY_COIN) || '0', 10) || 0; } catch (e) { return 0; } };
  const saveCoins = (n) => { try { localStorage.setItem(KEY_COIN, String(n)); } catch (e) { /* 忽略 */ } };

  const PAL = ['#1b1614', '#4a3423', '#7f5132', '#a3733c', '#c9a24b', '#e8c86a', '#f6e8a8', '#ffffff'];

  function quant(hex, level) { /* 颜色量化到 8 档明度 */
    const n = parseInt(hex.replace('#', ''), 16);
    const f = 0.35 + level * 0.65 / 7;
    return 'rgb(' + Math.round(((n >> 16) & 255) * f) + ',' + Math.round(((n >> 8) & 255) * f) + ',' + Math.round((n & 255) * f) + ')';
  }

  const ext = {
    id: 'ext_pixel',
    name: '像素扩展',
    desc: '8-bit 像素画风 + 金币收藏玩法 + CRT 扫描线',
    enabled: localStorage.getItem(KEY_ON) === '1',
    goldMode: false,

    onBoot(pm) {
      ext._brickCount = null;
      ext._coins = coins();
      ext.goldMode = ext._coins >= GOLD_UNLOCK;
    },

    onLobby(root, Lobby, pm) {
      if (!root) return;
      const box = document.createElement('div');
      box.className = 'panel';
      const h = document.createElement('h2');
      h.className = 'panel-title';
      h.textContent = '扩展 · 像素世界';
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
      lab.appendChild(document.createTextNode(' 像素画风接管比赛画面（8-bit + 扫描线）'));
      box.appendChild(lab);
      const info = document.createElement('p');
      info.className = 'hint';
      box.appendChild(info);
      const paint = function () {
        const c = coins();
        info.textContent = '像素金币：' + c + (c >= GOLD_UNLOCK
          ? ' · 已解锁金砖模式（金砖血量 -15%，击碎 +2 金币）'
          : ' · 再攒 ' + (GOLD_UNLOCK - c) + ' 枚解锁金砖模式');
      };
      paint();
      root.appendChild(box);
      ext._lobbyPaint = paint;
    },

    /* 玩法接线：开赛前决定本局是否金砖；每帧 diff 砖块击碎数发金币 */
    onStart(cfg, entries, opts, pm) {
      ext._coins = coins();
      ext.goldMode = ext._coins >= GOLD_UNLOCK;
      if (ext.goldMode && ext.enabled) {
        cfg.hpGrowth = (cfg.hpGrowth || 1.12) * 0.85; /* 金砖整体更脆 */
        cfg.trackName = (cfg.trackName || '') + ' · 金砖';
      }
      ext._brickCount = null;
      ext._sessionCoins = 0;
      return true;
    },

    onUpdate(world, dt, pm) {
      if (!ext.enabled) return;
      const alive = world.bricks.reduce((s, b) => s + (b.active ? 1 : 0), 0);
      if (ext._brickCount != null && alive < ext._brickCount) {
        const broke = ext._brickCount - alive;
        const gain = broke * (ext.goldMode ? 2 : 1);
        ext._sessionCoins += gain;
        ext._coins = coins() + ext._sessionCoins;
        saveCoins(ext._coins);
        const lead = world.leader();
        if (lead) world.popText(lead.x, lead.y - 34, '+' + gain + ' 金币', '#ffd76a');
        if (ext._lobbyPaint && ext._sessionCoins % 10 < broke) ext._lobbyPaint();
      }
      ext._brickCount = alive;
    },

    /* 画风接管：整个场景按像素格重绘 */
    drawScene(ctx, world, camera, renderer) {
      const dpr = renderer.dpr;
      camera.applyTransform(ctx, dpr);
      const c = world.cfg;
      ctx.imageSmoothingEnabled = false;
      const snap = (v) => Math.round(v / PX) * PX;

      for (let t = 0; t < world.trackCount; t++) {
        const x = world.laneX(t);
        const top = world.laneTopY();
        const hh = world.finishY - top + c.finishPad * 0.5;
        /* 白底赛道 + 稀疏棋盘暗纹（限定赛道区域，避免全屏逐格遍历卡顿） */
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x, top, c.trackW, hh);
        ctx.fillStyle = 'rgba(120,90,50,0.06)';
        for (let gy = snap(top); gy < top + hh; gy += PX * 4) {
          for (let gx = snap(x); gx < x + c.trackW; gx += PX * 4) {
            if (((gx + gy) / (PX * 4)) % 2 === 0) ctx.fillRect(gx, gy, PX * 4, PX * 4);
          }
        }
        ctx.fillStyle = '#12100e';
        ctx.fillRect(x, top, PX, hh);
        ctx.fillRect(x + c.trackW - PX, top, PX, hh);
        ctx.fillRect(x, top, c.trackW, PX);
        ctx.fillRect(x, top + hh - PX, c.trackW, PX);
      }

      /* 砖块：像素格血条 + 8 档量化色 */
      for (const b of world.bricks) {
        if (!b.active) continue;
        const bx = snap(b.x), by = snap(b.y), bw = Math.max(PX, snap(b.w)), bh = Math.max(PX, snap(b.h));
        const ratio = b.maxHp > 0 ? b.hp / b.maxHp : 0;
        const lvl = Math.max(1, Math.ceil(ratio * 7));
        ctx.fillStyle = quant(b.brittle > 0 ? '#8fd8f0' : (this.goldMode && world.cfg.trackName.indexOf('金砖') >= 0 ? '#e8b731' : '#c96a3c'), lvl);
        ctx.fillRect(bx, by, bw, bh);
        /* 像素格血条（底边一格一格熄灭） */
        const cells = 12;
        const lit = Math.ceil(ratio * cells);
        const cw = bw / cells;
        ctx.fillStyle = '#12100e';
        for (let i = lit; i < cells; i++) ctx.fillRect(bx + i * cw, by + bh - PX, cw - 1, PX);
        /* 受击白闪 */
        if (b.hitFlash > 0) {
          ctx.fillStyle = 'rgba(255,255,255,' + Math.min(0.85, b.hitFlash / 0.12) + ')';
          ctx.fillRect(bx, by, bw, bh);
        }
        /* 内部像素纹理 */
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        for (let px = bx + PX * 2; px < bx + bw - PX; px += PX * 4) {
          ctx.fillRect(px, by + PX, PX, PX);
          ctx.fillRect(px, by + bh - PX * 2, PX, PX);
        }
      }
      /* 层血量文字：整层聚合显示（世界坐标，保持原逻辑） */
      for (let t = 0; t < world.trackCount; t++) {
        const stats = world.layerStats(t);
        const U = window.BHM.U;
        for (let l = 0; l < c.layers; l++) {
          const s = stats[l];
          if (s.ratio <= 0) continue;
          const y = world.fieldTop + l * (c.brickH + c.brickGap);
          ctx.fillStyle = '#12100e';
          ctx.font = '700 ' + Math.round(c.brickH * 0.58) + 'px "Courier New", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(U.fmt(s.hp) + '(' + U.pct(s.hp, s.max) + ')', world.laneX(t) + c.trackW / 2, y + c.brickH / 2 + 1);
        }
      }

      /* 终点线：像素棋盘旗 */
      for (let t = 0; t < world.trackCount; t++) {
        const x = world.laneX(t);
        for (let i = 0; i * PX < c.trackW; i++) {
          for (let j = 0; j < 2; j++) {
            ctx.fillStyle = (i + j) % 2 ? '#12100e' : '#ffffff';
            ctx.fillRect(x + i * PX, world.finishY + j * PX - PX, PX, PX);
          }
        }
      }

      /* 球：像素圆盘（网格覆盖圆） */
      for (const ball of world.balls) {
        if (!ball.active) continue;
        const cell = Math.max(2, Math.round(ball.r / 3));
        const rad = ball.r;
        ctx.fillStyle = ball.color;
        for (let gy = -rad; gy <= rad; gy += cell) {
          for (let gx = -rad; gx <= rad; gx += cell) {
            if (gx * gx + gy * gy <= rad * rad) {
              ctx.fillRect(snap(ball.x + gx), snap(ball.y + gy), cell, cell);
            }
          }
        }
        /* 像素高光 */
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        ctx.fillRect(snap(ball.x - rad * 0.45), snap(ball.y - rad * 0.45), cell, cell);
      }

      /* 克隆体尾影（像素方块版） */
      for (const g of world.ghosts) {
        const a = Math.max(0, g.life / g.max);
        ctx.save();
        ctx.globalAlpha = a * 0.3;
        ctx.fillStyle = g.color;
        const s2 = Math.max(PX, snap(g.r * (0.55 + 0.45 * a)));
        ctx.fillRect(snap(g.x - s2 / 2), snap(g.y - s2 / 2), s2, s2);
        ctx.restore();
      }

      /* 道具：像素方块包 */
      const ICON = { dmg: '伤', speed: '速', skill: '技', heal: '愈' };
      const COL = { dmg: '#ff8a3d', speed: '#5ec8ff', skill: '#c77dff', heal: '#9be7a5' };
      for (const it of world.items) {
        const s2 = Math.max(PX * 2, snap(it.r * 2));
        ctx.fillStyle = '#12100e';
        ctx.fillRect(snap(it.x - s2 / 2 - PX / 2), snap(it.y - s2 / 2 - PX / 2), s2 + PX, s2 + PX);
        ctx.fillStyle = COL[it.kind] || '#fff';
        ctx.fillRect(snap(it.x - s2 / 2), snap(it.y - s2 / 2), s2, s2);
        ctx.fillStyle = '#12100e';
        ctx.font = '700 12px "Courier New", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(ICON[it.kind] || '?', it.x, it.y + 1);
      }

      /* 特效与文字仍用默认实现（世界坐标，风格兼容） */
      renderer.drawFx(ctx, world);
      renderer.drawTexts(ctx, world);
      renderer.drawLabels(ctx, world);
      ctx.imageSmoothingEnabled = true;
    },

    /* CRT 扫描线 + 轻微暗角（覆盖层，像素风开启时生效） */
    onOverlay(world, ctx, view, pm) {
      if (!ext.enabled || world.state === 'intro') return;
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.10)';
      for (let y = 0; y < view.h; y += 4) ctx.fillRect(0, y, view.w, 1);
      const g = ctx.createRadialGradient(view.w / 2, view.h / 2, Math.min(view.w, view.h) * 0.45, view.w / 2, view.h / 2, Math.max(view.w, view.h) * 0.75);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(0,0,0,0.28)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, view.w, view.h);
      ctx.restore();
    },

    onFinish(result, pm) {
      if (ext._sessionCoins && ext._lobbyPaint) ext._lobbyPaint();
    },
  };
  PM.registerSystem(ext);
})();
