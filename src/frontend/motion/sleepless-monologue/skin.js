/* 不眠独白 · SDK 生命周期适配
   复刻基础浮窗的单行平行左对齐 + 逐字模糊，参数固定写在 style.css。
   只消费 SDK frame 数据，不建第二套时钟、不自行拆句。 */
(function () {
  'use strict';

  var stage, list, clock;
  var built = false;
  var lastIdx = -999;
  var lastLinesSig = '';
  var disposed = false;

  /* 逐字模糊状态 */
  var revealIdx = -1;
  var revealSpans = [];
  var revealFrame = 0;
  var REVEAL_SCALE = 1.6;

  var PREV_ROWS = 1;
  var NEXT_ROWS = 2;
  var CUR_EM = 55;
  var OTHER_SIZE = 40;      // 相邻已播/预备行字号
  var OTHER_STEP = 10;      // 每超出一行缩小的字号
  var OTHER_MIN = 10;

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

  function build(lines) {
    list.innerHTML = '';
    lines.forEach(function (ln, i) {
      var div = document.createElement('div');
      div.className = 'line other';
      div.dataset.index = i;
      var row = document.createElement('span');
      row.className = 'row';
      var tri = document.createElement('span');
      tri.className = 'tri';
      tri.textContent = '\u25B6';
      row.appendChild(tri);
      var text = document.createElement('span');
      text.className = 'text';
      var ws = normalizeWordList(ln) || plainWordList(ln);
      if (ws) {
        ws.forEach(function (w) {
          var sp = document.createElement('span');
          sp.className = 'w';
          sp.dataset.start = w.start_ms;
          sp.dataset.end = w.end_ms;
          sp.textContent = w.text;
          text.appendChild(sp);
        });
      } else {
        var sp = document.createElement('span');
        sp.className = 'w';
        sp.textContent = ln.text || '';
        text.appendChild(sp);
      }
      row.appendChild(text);
      div.appendChild(row);
      list.appendChild(div);
    });
    built = true;
  }

  /* ── 逐字模糊（只在当前行） ──────────────────────────── */
  function clearRevealLine(lineEl) {
    if (!lineEl) return;
    lineEl.querySelectorAll('.text .w').forEach(function (w) {
      w.style.opacity = '';
      w.style.filter = '';
      w.style.transform = '';
      w._rvState = -1;
    });
  }

  function updateReveal(idx, pos) {
    var children = list.children;
    if (idx < 0 || idx >= children.length) return;
    var textEl = children[idx].querySelector('.text');
    if (!textEl) return;
    var switched = false;
    if (revealIdx !== idx) {
      if (revealIdx >= 0) clearRevealLine(children[revealIdx]);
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
    if (!built || disposed || !clock) return;
    var pos = clock.position();
    updateReveal(lastIdx, pos);
    revealFrame = requestAnimationFrame(tickReveal);
  }

  function stopReveal() {
    if (revealFrame) cancelAnimationFrame(revealFrame);
    revealFrame = 0;
    if (revealIdx >= 0) clearRevealLine(list.children[revealIdx]);
    revealIdx = -1;
    revealSpans = [];
  }

  /* ── 行管理：当前行 + 上下行（other 样式） ───────────── */
  function lineIndex(lines, line) {
    if (!line) return -1;
    for (var i = 0; i < lines.length; i++) {
      if (lines[i] === line) return i;
    }
    return -1;
  }

  function otherSize(dist) {
    return Math.max(OTHER_MIN, OTHER_SIZE - OTHER_STEP * (dist - 1));
  }

  function updateClasses(idx) {
    var children = list.children;
    var start = idx - PREV_ROWS;
    var end = idx + NEXT_ROWS;
    stage.classList.add('reveal-on');
    for (var i = 0; i < children.length; i++) {
      var el = children[i];
      el.classList.remove('current', 'other', 'off');
      var dist = Math.abs(i - idx);
      el.style.fontSize = i === idx ? '' : otherSize(dist) + 'px';
      var visible = i >= start && i <= end;
      if (i === idx) {
        el.classList.add('current');
      } else {
        el.classList.add('other');
        if (!visible) el.classList.add('off');
      }
    }
  }

  /* ── 滚动位移：切行时锁定一次目标 ────────────────────── */
  var scrollTargetY = null;

  /* 字号过渡期间 offsetTop 是中间值，用禁用过渡的隐藏盒按目标字号量最终位置 */
  function anchorOffsetTop(start) {
    var box = document.createElement('div');
    box.className = 'measure-box';
    for (var i = 0; i <= start; i++) box.appendChild(list.children[i].cloneNode(true));
    stage.appendChild(box);
    var top = box.children[start] ? box.children[start].offsetTop : 0;
    stage.removeChild(box);
    return top;
  }

  function applyScroll(idx) {
    if (idx < 0 || idx >= list.children.length) return;
    /* 以可见区第一行（已播行）为锚点：锚定当前行会把已播行顶出视口被裁掉 */
    var start = Math.max(0, idx - PREV_ROWS);
    var anchorTop = anchorOffsetTop(start);
    var target = -anchorTop + 20;
    if (scrollTargetY === target) return;
    scrollTargetY = target;
    list.style.transform = 'translateY(' + target + 'px)';
  }

  /* ── 生命周期 ────────────────────────────────────────── */
  window.JL_SKIN = {
    mount(ctx) {
      if (disposed) return;
      stage = document.getElementById('stage');
      list = document.getElementById('list');
      clock = ctx.clock;
    },

    render(frame) {
      if (disposed || !stage || !list) return;

      /* 字体固定写在 style.css（112-上首壹方体），不消费 frame.fontFamily */
      var lines = frame.lines || [];
      var sig = lines.length + '|' + (lines[0] ? lines[0].text : '') + '|' +
                (lines[lines.length - 1] ? lines[lines.length - 1].text : '');
      if (sig !== lastLinesSig) {
        lastLinesSig = sig;
        build(lines);
        scrollTargetY = null;
      }

      if (!built || !lines.length) return;

      var idx = lineIndex(lines, frame.line);

      if (idx < 0 || frame.status === 'idle' || frame.status === 'no_lyric') {
        if (lastIdx !== -999) {
          Array.from(list.children).forEach(function (el) {
            el.classList.remove('current', 'off');
            el.classList.add('other');
          });
          lastIdx = -999;
          stopReveal();
        }
        return;
      }

      if (idx !== lastIdx) {
        updateClasses(idx);
        applyScroll(idx);
        lastIdx = idx;
      }

      /* 逐字模糊：播放时启动 rAF，暂停时停掉 */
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
      }
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      stopReveal();
      if (list) list.innerHTML = '';
      built = false;
    },
  };
})();
