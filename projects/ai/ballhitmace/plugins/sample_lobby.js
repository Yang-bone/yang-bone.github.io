/* sample_lobby.js — 大厅工具箱示例插件
 * 演示：onLobby 往大厅注入自定义 GUI（按钮 + 实时文本），
 * onFinish 在结算时把战报摘要写进注入的区块。
 * 按钮一：所有球位伤害一键拉到 50；
 * 按钮二：所有球位颜色随机。 */
(function () {
  const PM = window.PluginManager;

  function randHex() {
    const h = '0123456789abcdef';
    let s = '#';
    for (let i = 0; i < 6; i++) s += h[Math.floor(Math.random() * 16)];
    return s;
  }

  PM.registerSystem({
    id: 'sample_lobby',
    name: '大厅工具箱',
    desc: '大厅一键调伤/随机配色，结算摘要回显',

    onLobby(root, Lobby, pm) {
      if (!root || !Lobby || !Lobby.balls) return;
      const box = document.createElement('div');
      box.className = 'panel';
      const h = document.createElement('h2');
      h.textContent = '插件区块 · 大厅工具箱';
      box.appendChild(h);

      const bar = document.createElement('div');
      bar.className = 'btn-bar';
      const b1 = document.createElement('button');
      b1.className = 'btn-action';
      b1.type = 'button';
      b1.textContent = '全部伤害→50';
      b1.addEventListener('click', function () {
        Lobby.balls.forEach(function (b) { b.dmg = 50; });
        Lobby.renderBallSlots();
        Lobby.updateSummary();
        note.textContent = '已把所有球位伤害设为 50';
      });
      const b2 = document.createElement('button');
      b2.className = 'btn-action';
      b2.type = 'button';
      b2.textContent = '全部配色随机';
      b2.addEventListener('click', function () {
        Lobby.balls.forEach(function (b) { b.color = randHex(); });
        Lobby.renderBallSlots();
        note.textContent = '已随机重新配色';
      });
      bar.appendChild(b1);
      bar.appendChild(b2);
      box.appendChild(bar);

      const note = document.createElement('p');
      note.style.cssText = 'margin:8px 0 0;font-size:12px;color:var(--ink-soft)';
      note.textContent = '当前共 ' + pm.balls.length + ' 个球插件、' + pm.systems.length + ' 个系统插件。';
      box.appendChild(note);
      root.appendChild(box);
      pm._note = note;
    },

    onFinish(result, pm) {
      if (!pm._note || !result || !result.winner) return;
      const w = result.winner;
      pm._note.textContent = '上一场：' + w.name + ' 以「' + (result.reason === 'reach' ? '率先抵达终点' : '判定/终结') +
        '」获胜，用时 ' + (result.world ? result.world.time.toFixed(1) : '?') + ' 秒。';
    },
  });
})();
