/* sample_duo.js — 同赛道双球混战示例插件
 * 演示：onStart 往比赛里动态加球 + onLobby 往大厅注入开关。
 * 勾选「同赛道双球」后，下一场比赛会在每条赛道再塞入一个炸弹球，
 * 同赛道两球互相碰撞、抢同一层砖，纯混战。 */
(function () {
  const PM = window.PluginManager;

  PM.registerSystem({
    id: 'sample_duo',
    name: '同赛道双球',
    desc: '每条赛道再塞一个炸弹球，同轨混战',
    enabled: false,

    onLobby(root, Lobby, pm) {
      if (!root) return;
      const box = document.createElement('div');
      box.className = 'rule';
      const lab = document.createElement('label');
      lab.className = 'radio';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = pm.enabled;
      input.addEventListener('change', function () { pm.enabled = input.checked; });
      lab.appendChild(input);
      lab.appendChild(document.createTextNode(' 同赛道双球混战（插件示例）'));
      box.appendChild(lab);
      const tip = document.createElement('p');
      tip.style.cssText = 'margin:6px 0 0;font-size:11.5px;color:var(--ink-soft)';
      tip.textContent = '勾选后下一场比赛每条赛道加入一个额外炸弹球，同轨互相碰撞抢砖。';
      box.appendChild(tip);
      root.appendChild(box);
    },

    onStart(cfg, entries, opts, pm) {
      if (!pm.enabled) return true;
      const bomb = pm.get('bomb_ball') || (entries[0] && entries[0].plugin);
      if (!bomb) return true;
      const n = entries.length;
      for (let i = 0; i < n; i++) {
        entries.push({
          plugin: bomb,
          track: entries[i].track != null ? entries[i].track : i, /* 与对应球同赛道 */
          cfg: {
            name: entries[i].cfg.name + '·混战',
            dmg: 26,
            speed: 300,
            radius: 13,
            angle: 90 + (i % 2 ? -35 : 35),
            color: '#ff5d5d',
            hp: 90,
            crit: 0.08,
            skillPower: 1,
          },
        });
      }
      return true;
    },
  });
})();
