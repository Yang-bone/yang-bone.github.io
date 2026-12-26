/* ext_flashlight.js — 手电筒扩展（特效+玩法）
 * 概念：整条赛道沉入黑暗，每个球头顶一盏手电筒——光锥沿运动方向照亮前方，
 * 光圈之外看不清砖块血量，竞速变成“探路”。纯视觉叠加，不改物理与数值。
 * 钩子：onLobby（大厅开关）+ onOverlay（黑暗幕布与光圈挖洞）。
 * 开关状态记在浏览器本机（localStorage），刷新后保持。 */
(function () {
  const PM = window.PluginManager;
  const KEY = 'bhm_ext_flashlight';

  const ext = {
    id: 'ext_flashlight',
    name: '手电筒扩展',
    desc: '赛道沉入黑暗，球头手电筒照亮前方光锥',
    enabled: localStorage.getItem(KEY) === '1',

    onLobby(root, Lobby, pm) {
      if (!root) return;
      const box = document.createElement('div');
      box.className = 'panel';
      const h = document.createElement('h2');
      h.className = 'panel-title';
      h.textContent = '扩展 · 手电筒';
      box.appendChild(h);
      const lab = document.createElement('label');
      lab.className = 'check';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = ext.enabled;
      cb.addEventListener('change', function () {
        ext.enabled = cb.checked;
        try { localStorage.setItem(KEY, cb.checked ? '1' : '0'); } catch (e) { /* 无痕模式忽略 */ }
      });
      lab.appendChild(cb);
      lab.appendChild(document.createTextNode(' 开启黑暗隧道（比赛时只有球的手电筒光锥可见）'));
      box.appendChild(lab);
      const tip = document.createElement('p');
      tip.className = 'hint';
      tip.textContent = '光锥沿球运动方向前探；建议与「像素扩展」分开使用。';
      box.appendChild(tip);
      root.appendChild(box);
    },

    onOverlay(world, ctx, view, pm) {
      if (!ext.enabled || world.state === 'intro') return;
      const cam = window.BHM.Game.camera;
      if (!cam) return;
      /* dpr 必须与渲染器一致（渲染器封顶 2），否则离屏层与主画布错位 */
      const rd = window.BHM.Game.renderer;
      const dpr = (rd && rd.dpr) || 1;
      /* 离屏合成：先铺暗幕，再挖洞，最后整层压回主画布，
         避免 destination-out 把下层世界一起擦掉 */
      if (!ext._off) {
        ext._off = document.createElement('canvas');
        ext._offCtx = ext._off.getContext('2d');
      }
      const off = ext._off, oc = ext._offCtx;
      const bw = Math.round(view.w * dpr), bh = Math.round(view.h * dpr);
      if (off.width !== bw || off.height !== bh) { off.width = bw; off.height = bh; }
      oc.setTransform(dpr, 0, 0, dpr, 0, 0);
      oc.clearRect(0, 0, view.w, view.h);
      oc.fillStyle = 'rgba(10, 10, 15, 0.93)';
      oc.fillRect(0, 0, view.w, view.h);
      oc.globalCompositeOperation = 'destination-out';
      const toScreen = (wx, wy) => ({
        x: (wx - cam.x) * cam.zoom + view.w / 2,
        y: (wy - cam.y) * cam.zoom + view.h / 2,
      });
      for (const b of world.balls) {
        if (!b.active) continue;
        const p = toScreen(b.x, b.y);
        const rr = Math.max(64, b.r * cam.zoom * 5.5);
        /* 头顶光圈 */
        let g = oc.createRadialGradient(p.x, p.y, rr * 0.15, p.x, p.y, rr);
        g.addColorStop(0, 'rgba(0,0,0,0.98)');
        g.addColorStop(0.6, 'rgba(0,0,0,0.55)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        oc.fillStyle = g;
        oc.beginPath();
        oc.arc(p.x, p.y, rr, 0, Math.PI * 2);
        oc.fill();
        /* 手电筒光锥：沿速度方向拉长的椭圆洞 */
        const sp = Math.hypot(b.vx, b.vy);
        if (sp > 1) {
          const ang = Math.atan2(b.vy, b.vx);
          const L = rr * 2.6;
          const ex = p.x + Math.cos(ang) * L * 0.45;
          const ey = p.y + Math.sin(ang) * L * 0.45;
          oc.save();
          oc.translate(ex, ey);
          oc.rotate(ang);
          oc.scale(1.9, 0.75);
          g = oc.createRadialGradient(0, 0, rr * 0.1, 0, 0, L * 0.62);
          g.addColorStop(0, 'rgba(0,0,0,0.9)');
          g.addColorStop(0.7, 'rgba(0,0,0,0.4)');
          g.addColorStop(1, 'rgba(0,0,0,0)');
          oc.fillStyle = g;
          oc.beginPath();
          oc.arc(0, 0, L * 0.62, 0, Math.PI * 2);
          oc.fill();
          oc.restore();
        }
        /* 暖黄灯芯点缀（叠加层，画在洞中心微亮） */
        oc.globalCompositeOperation = 'source-over';
        g = oc.createRadialGradient(p.x, p.y, 0, p.x, p.y, rr * 0.5);
        g.addColorStop(0, 'rgba(255,225,150,0.16)');
        g.addColorStop(1, 'rgba(255,225,150,0)');
        oc.fillStyle = g;
        oc.beginPath();
        oc.arc(p.x, p.y, rr * 0.5, 0, Math.PI * 2);
        oc.fill();
        oc.globalCompositeOperation = 'destination-out';
      }
      /* 终点线透出微光，保留方向感 */
      oc.globalCompositeOperation = 'destination-out';
      for (let t = 0; t < world.trackCount; t++) {
        const f1 = toScreen(world.laneX(t), world.finishY);
        const f2 = toScreen(world.laneX(t) + world.cfg.trackW, world.finishY);
        const gm = oc.createLinearGradient(f1.x, f1.y - 40, f1.x, f1.y + 40);
        gm.addColorStop(0, 'rgba(0,0,0,0)');
        gm.addColorStop(0.5, 'rgba(0,0,0,0.35)');
        gm.addColorStop(1, 'rgba(0,0,0,0)');
        oc.fillStyle = gm;
        oc.fillRect(f1.x, f1.y - 40, f2.x - f1.x, 80);
      }
      oc.globalCompositeOperation = 'source-over';
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(off, 0, 0);
      ctx.restore();
    },
  };
  PM.registerSystem(ext);
})();
