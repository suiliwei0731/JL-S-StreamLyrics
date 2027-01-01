/* 星垂夜语 · SDK 生命周期适配
   - 引擎在 mount(ctx) 内创建，播放时钟统一读 ctx.clock
   - render(frame) 只消费 SDK 处理好的 frame.line / frame.pos / frame.fontFamily
   - dispose() 只做销毁清理，不改变播放期间的调度与画面 */
(function () {
  "use strict";
  let engine = null;
  let lastFont = "";
  let disposed = false;

  window.JL_SKIN = {
    async mount(ctx) {
      if (disposed) return;
      engine = window.SNW.create({
        host: document.getElementById("stage"),
        clock: ctx.clock,
      });
      window.__fx = engine; // 调试 / 离屏截图句柄
    },

    render(frame) {
      if (disposed || !engine) return;
      const fam = String(frame.fontFamily || "");
      if (fam && fam !== lastFont) {
        lastFont = fam;
        engine.applyFont(fam);
      }
      engine.setLine(frame.line, frame.pos);
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      if (engine && typeof engine.destroy === "function") engine.destroy();
      engine = null;
      window.__fx = null;
    },
  };
})();
