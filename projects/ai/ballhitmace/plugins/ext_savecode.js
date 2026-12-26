/* ext_savecode.js — 存档码面板（系统插件）
 * 把整套比赛配置压成一段可粘贴分享的存档码，粘在链接尾部即可传给别的机会：
 *   xxx.com/index.html?SVW=v1-3k-eyJ2Ijox...
 * 覆盖内容：参赛球全部属性、赛道 21 项参数、12 个规则开关与反伤数值、开局视角、
 * 录制/音效开关、三大扩展开关与扩展进度（像素金币/构建数），可选带上最近战绩。
 * 编码与校验逻辑在 js/savecode.js，本文件只负责界面。 */
(function () {
  const PM = window.PluginManager;
  const SC = window.BHM && window.BHM.SaveCode;
  if (!SC) return;

  const ext = {
    id: 'ext_savecode',
    name: '存档码',
    desc: '一键保存/载入整套配置，战绩可选随码分享',
    includeHistory: false,
  };

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function btn(label, cls, fn) {
    const b = el('button', cls || 'btn-ghost');
    b.type = 'button';
    b.textContent = label;
    b.addEventListener('click', fn);
    return b;
  }

  /* 复制：优先剪贴板 API，file:// 等不安全上下文退回临时 textarea */
  function copy(text, done) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { fallback(); });
    } else fallback();
    function fallback() {
      const ta = el('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;left:-9999px;top:0';
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      done(ok);
    }
  }

  PM.registerSystem(ext);

  ext.onLobby = function (root, Lobby, pm) {
    if (!root || !Lobby) return;
    const box = el('div', 'panel');
    box.appendChild(el('h2', 'panel-title', '存档码 · 保存与分享'));

    const row1 = el('div', 'row-inline');
    const chk = el('label', 'check');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = ext.includeHistory;
    cb.addEventListener('change', function () { ext.includeHistory = cb.checked; });
    chk.appendChild(cb);
    chk.appendChild(document.createTextNode(' 一并带上最近战绩'));
    row1.appendChild(chk);
    row1.appendChild(btn('生成存档码', 'btn-action', generate));
    row1.appendChild(btn('复制到剪贴板', 'btn-ghost', function () {
      if (!out.value) { note('请先生成存档码'); return; }
      copy(out.value, function (ok) {
        if (ok) note('已复制整条链接，直接发给别人即可。', 'ok');
        else note('浏览器拒绝自动复制，请手动全选复制下方内容。');
      });
    }));
    box.appendChild(row1);

    const outWrap = el('label', 'fld');
    outWrap.appendChild(el('span', 'fld-label', '存档链接（可整条粘贴给别人，也可只用后面的码）'));
    const out = el('textarea');
    out.id = 'svw-out';
    out.rows = 3;
    out.readOnly = true;
    out.spellcheck = false;
    out.placeholder = '点击上方「生成存档码」，这里会出现完整链接。';
    outWrap.appendChild(out);
    box.appendChild(outWrap);

    const inWrap = el('label', 'fld');
    inWrap.appendChild(el('span', 'fld-label', '载入存档码（支持纯码或完整链接）'));
    const inp = el('textarea');
    inp.id = 'svw-in';
    inp.rows = 3;
    inp.spellcheck = false;
    inp.placeholder = '例如：v1-3k-eyJ2Ijox... 或 https://xxx.com/index.html?SVW=v1-3k-eyJ2Ijox...';
    inWrap.appendChild(inp);
    box.appendChild(inWrap);

    const row2 = el('div', 'row-inline');
    row2.appendChild(btn('载入这套配置', 'btn-action', function () { loadFrom(inp.value); }));
    row2.appendChild(btn('清空战绩', 'btn-ghost', function () {
      if (!SC.readHistory().length) { note('本机还没有战绩记录。'); return; }
      SC.clearHistory();
      paintHistory();
      note('战绩记录已清空。', 'ok');
    }));
    box.appendChild(row2);

    const tip = el('p', 'hint');
    tip.id = 'svw-note';
    box.appendChild(tip);

    const histWrap = el('div', 'svw-history');
    histWrap.id = 'svw-history';
    box.appendChild(histWrap);

    root.appendChild(box);
    ext._note = tip;
    ext._out = out;
    ext._hist = histWrap;
    paintHistory();

    /* 通过 ?SVW= 进页面时，boot 已把结果暂存，这里回显 */
    if (SC._urlError) {
      note('链接里的存档码没能载入：' + SC._urlError, 'err');
      SC._urlError = null;
    } else if (SC._loadedMsg) {
      note('已从存档码载入：' + SC._loadedMsg, 'ok');
    }

    function generate() {
      const state = {
        track: Lobby.track,
        balls: Lobby.balls,
        cameraMode: Lobby.cameraMode,
        record: Lobby.record,
        sound: Lobby.sound,
        includeHistory: ext.includeHistory,
      };
      let code;
      try {
        code = SC.encode(state);
      } catch (err) {
        note('生成失败：' + (err && err.message ? err.message : err), 'err');
        return;
      }
      ext._lastCode = code;
      out.value = SC.buildShareUrl(code);
      const kb = (code.length / 1024).toFixed(2);
      note('已生成存档码，长度 ' + code.length + ' 字符（约 ' + kb + ' KB）。' +
        (ext.includeHistory ? '含最近战绩。' : '未含战绩。') +
        '对方打开链接即恢复本套设置；扩展开关会随链接一起生效。', 'ok');
    }

    function loadFrom(raw) {
      const text = (raw || '').trim();
      if (!text) { note('请先粘贴存档码或完整链接。'); return; }
      const res = SC.decode(text);
      if (!res.ok) { note('载入失败：' + res.error, 'err'); return; }
      /* 扩展开关要生效必须在插件加载前写回本地存储，因此统一走带 ?SVW= 的重载 */
      SC.applyExtToStorage(res.state.ext);
      const url = SC.buildShareUrl(text.indexOf('=') >= 0 ? (text.match(/[?&](?:SVW|savecode)=([^&\s]+)/i) || [])[1] : text);
      note('正在载入，页面将刷新一次以同时应用扩展开关……', 'ok');
      setTimeout(function () { location.href = url; }, 120);
    }

    function note(msg, kind) {
      tip.textContent = msg;
      tip.className = 'hint' + (kind ? ' svw-' + kind : '');
    }
    ext._note = note;

    function paintHistory() {
      const list = SC.readHistory();
      const wrap = ext._hist;
      wrap.innerHTML = '';
      if (!list.length) {
        wrap.appendChild(el('p', 'hint', '本机战绩：还没有记录。比完一场会自动留下结果摘要。'));
        return;
      }
      wrap.appendChild(el('span', 'fld-label', '本机战绩（最近 ' + list.length + ' 场，仅存浏览器）'));
      const table = el('table', 'svw-table');
      const thead = el('thead');
      const hr = el('tr');
      ['时间', '胜者', '用时', '结局', '赛道'].forEach(function (h) {
        const th = el('th');
        th.textContent = h;
        hr.appendChild(th);
      });
      thead.appendChild(hr);
      table.appendChild(thead);
      const tb = el('tbody');
      list.slice(0, 12).forEach(function (r) {
        const tr = el('tr');
        [r.when, r.winner, r.time, r.reason, r.track].forEach(function (v) {
          const td = el('td');
          td.textContent = (v === undefined || v === null || v === '') ? '—' : String(v);
          tr.appendChild(td);
        });
        tb.appendChild(tr);
      });
      table.appendChild(tb);
      wrap.appendChild(table);
    }
    ext._paintHistory = paintHistory;
  };

  /* 结算时自动记一条战绩 */
  ext.onFinish = function (result, pm) {
    if (!result || !result.world) return;
    const w = result.world;
    const win = result.winner;
    const REASON = { reach: '率先抵达终点', destroy: '对手耐久耗尽', last: '对手全部出局', timeout: '时间到判定' };
    SC.addResult({
      when: new Date().toLocaleString('zh-CN', { hour12: false }).replace(/\//g, '-'),
      winner: win ? win.name : '无人获胜',
      time: (w.time || 0).toFixed(2) + 's',
      reason: REASON[w.finishReason] || (w.finishReason || '结束'),
      track: (w.cfg && w.cfg.trackName) || '—',
      balls: (w.contenders ? w.contenders().length : 0) + '/' + ((w.cfg && w.cfg.layers) || '?') + '层',
      hp: (w.cfg && w.cfg.totalHp) || 0,
      sim: w.simTime !== undefined ? Number(w.simTime.toFixed(2)) : undefined,
    });
    if (ext._paintHistory) ext._paintHistory();
  };
})();
