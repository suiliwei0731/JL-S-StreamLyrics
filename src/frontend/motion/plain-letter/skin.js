/* 素色信笺 · SDK 生命周期适配
   复刻基础浮窗双行信笺：整体居中 + 上句左偏 / 下句右偏错位 + 逐字模糊，滚动关。
   只消费 SDK frame 数据，不建第二套时钟、不自行拆句。 */
(function () {
  'use strict';

  var stage, upEl, downEl, clock;
  var disposed = false;
  var lastIdx = -999;
  var groupKey = '';

  /* 逐字模糊状态 */
  var revealIdx = -999;
  var revealSpans = [];
  var revealFrame = 0;
  var REVEAL_SCALE = 1.6;
  var CUR_EM = 50;

  /* ── 逐字 span 构建 ────────────────────────────────────── */
  function normalizeWordList(ln) {
    var ws = (ln && Array.isArray(ln.words) ? ln.words : []).filter(function (w) {
      return w && typeof w.text === 'string';
    }).map(function (w) {
      return { start_ms: w.start_ms, end_ms: w.end_ms, text: w.text };
    });
    if (!ws.length) return null;
    while (ws.length && !ws[0].text.trim()) ws.shift();
    while (ws.length && !ws[ws.length - 1].text.trim()) ws.pop();
    if (!ws.length) return null;
    ws[0].text = ws[0].text.replace(/^\s+/, '');
    ws[ws.length - 1].text = ws[ws.length - 1].text.replace(/\s+$/, '');
    return ws.map(function (w) { return w.text; }).join('') === ln.text ? ws : null;
  }

  function plainWordList(ln) {
    var text = (ln && ln.text) || '';
    if (!text) return null;
    var st = Number(ln.start_ms), en = Number(ln.end_ms);
    if (!Number.isFinite(st) || !Number.isFinite(en) || en <= st) {
      return [{ start_ms: st, end_ms: en, text: text }];
    }
    var n = text.length;
    var out = [];
    for (var i = 0; i < n; i++) {
      out.push({
        text: text[i],
        start_ms: Math.round(st + (en - st) * (i / n)),
        end_ms: Math.round(st + (en - st) * ((i + 1) / n)),
      });
    }
    return out;
  }

  function buildSlot(el, ln) {
    var textEl = el.querySelector('.text');
    if (!textEl) return;
    textEl.innerHTML = '';
    if (!ln) return;
    var ws = normalizeWordList(ln) || plainWordList(ln);
    if (ws) {
      ws.forEach(function (w) {
        var sp = document.createElement('span');
        sp.className = 'w';
        sp.dataset.start = w.start_ms;
        sp.dataset.end = w.end_ms;
        sp.textContent = w.text;
        textEl.appendChild(sp);
      });
    } else {
      var sp = document.createElement('span');
      sp.className = 'w';
      sp.textContent = ln.text || '';
      textEl.appendChild(sp);
    }
  }

  function lineIndex(lines, line) {
    if (!line) return -1;
    for (var i = 0; i < lines.length; i++) {
      if (lines[i] === line) return i;
    }
    return -1;
  }

  function lineSig(ln) {
    if (!ln) return '-';
    var n = (ln.words && ln.words.length) || 0;
    return String(ln.start_ms) + ',' + String(ln.end_ms) + ',' + n + ',' + (ln.text || '');
  }

  /* ── 槽位状态：current / done / off / empty ───────────── */
  function setSlotState(el, state) {
    el.classList.remove('current', 'done', 'off', 'empty');
    if (state) el.classList.add(state);
  }

  /* ── 逐字模糊（只在当前句） ──────────────────────────── */
  function clearRevealSlot(el) {
    if (!el) return;
    el.querySelectorAll('.text .w').forEach(function (w) {
      w.style.opacity = '';
      w.style.filter = '';
      w.style.transform = '';
      w._rvState = -1;
    });
  }

  function updateReveal(idx, pos) {
    if (idx < 0) return;
    var curEl = (idx % 2 === 0) ? upEl : downEl;
    var textEl = curEl.querySelector('.text');
    if (!textEl) return;
    var switched = false;
    if (revealIdx !== idx) {
      /* 换句：上一句（done）清回清晰，当前句重新套初始模糊态 */
      clearRevealSlot(upEl);
      clearRevealSlot(downEl);
      revealIdx = idx;
      revealSpans = Array.from(textEl.querySelectorAll('.w'));
      revealSpans.forEach(function (sp) { sp._rvState = -1; });
      revealSpans.forEach(function (sp) { sp.style.transition = 'none'; });
      switched = true;
    }
    var sung = 0;
    revealSpans.forEach(function (sp) {
      var st = Number(sp.dataset.start);
      if (Number.isFinite(st) && pos >= st) sung += Math.max(1, (sp.textContent || '').length);
    });
    var acc = 0;
    revealSpans.forEach(function (sp) {
      var len = Math.max(1, (sp.textContent || '').length);
      var startChar = acc;
      acc += len;
      var off = startChar - sung;
      var lv = off < 0 ? 0 : Math.min(4, off + 1);
      if (sp._rvState === lv) return;
      sp._rvState = lv;
      if (lv === 0) {
        sp.style.opacity = '';
        sp.style.filter = '';
        sp.style.transform = '';
      } else {
        var cfg = lv === 1 ? [0.28, 0.09]
          : lv === 2 ? [0.17, 0.15]
          : lv === 3 ? [0.08, 0.22]
          : [0, 0.26];
        sp.style.opacity = String(cfg[0]);
        sp.style.filter = 'blur(' + Math.round(cfg[1] * CUR_EM) + 'px)';
        sp.style.transform = 'scale(' + REVEAL_SCALE + ')';
      }
    });
    if (switched) {
      void textEl.offsetWidth;
      revealSpans.forEach(function (sp) { sp.style.transition = ''; });
    }
  }

  function tickReveal() {
    revealFrame = 0;
    if (disposed || !clock || lastIdx < 0) return;
    updateReveal(lastIdx, clock.position());
    revealFrame = requestAnimationFrame(tickReveal);
  }

  function stopReveal() {
    if (revealFrame) cancelAnimationFrame(revealFrame);
    revealFrame = 0;
    clearRevealSlot(upEl);
    clearRevealSlot(downEl);
    revealIdx = -999;
    revealSpans = [];
  }

  function clearSlots() {
    buildSlot(upEl, null);
    buildSlot(downEl, null);
    setSlotState(upEl, 'empty');
    setSlotState(downEl, 'empty');
  }

  /* ── 生命周期 ────────────────────────────────────────── */
  window.JL_SKIN = {
    mount(ctx) {
      if (disposed) return;
      stage = document.getElementById('stage');
      upEl = document.getElementById('up');
      downEl = document.getElementById('down');
      clock = ctx.clock;
    },

    render(frame) {
      if (disposed || !stage || !upEl || !downEl) return;

      /* 字体固定写在 style.css（默陌专辑手写体），不消费 frame.fontFamily */
      var lines = frame.lines || [];
      var idx = lineIndex(lines, frame.line);

      if (!lines.length || idx < 0 || frame.status === 'idle' || frame.status === 'no_lyric') {
        if (lastIdx !== -999 || groupKey !== '') {
          stopReveal();
          clearSlots();
          lastIdx = -999;
          groupKey = '';
        }
        return;
      }

      /* 双行按固定两句一组：偶数为上句、奇数为下句 */
      var group = idx - (idx % 2);
      var gkey = group + '|' + lineSig(lines[group]) + '|' + lineSig(lines[group + 1]);
      if (gkey !== groupKey) {
        groupKey = gkey;
        if (revealFrame) {
          cancelAnimationFrame(revealFrame);
          revealFrame = 0;
        }
        revealIdx = -999;
        revealSpans = [];
        buildSlot(upEl, lines[group]);
        buildSlot(downEl, lines[group + 1] || null);
      }

      stage.classList.add('reveal-on');

      var lower = idx === group + 1;
      if (lower) {
        setSlotState(upEl, 'done');
        setSlotState(downEl, 'current');
      } else {
        setSlotState(upEl, 'current');
        /* 逐字模糊模式下组内还没轮到的一句先隐藏，轮到时直接成为当前句 */
        setSlotState(downEl, lines[group + 1] ? 'off' : 'empty');
      }
      lastIdx = idx;

      /* 逐字模糊：播放时启动 rAF，暂停时停掉并按当前帧位置定格 */
      if (frame.playing) {
        if (!revealFrame) {
          updateReveal(idx, frame.pos || 0);
          revealFrame = requestAnimationFrame(tickReveal);
        }
      } else {
        if (revealFrame) {
          cancelAnimationFrame(revealFrame);
          revealFrame = 0;
        }
        updateReveal(idx, frame.pos || 0);
      }
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      stopReveal();
      if (upEl) clearSlots();
      stage = null;
      upEl = null;
      downEl = null;
      clock = null;
    },
  };
})();
