(function () {
  'use strict';

  const STATUS_LABELS = {
    unactivated: '未激活',
    active: '已激活',
    offline_active: '已激活',
    expired: '已到期',
    disabled: '已停用',
    revoked: '设备授权已失效',
    offline_expired: '离线有效期已结束',
  };

  function formatLicenseId(value) {
    const raw = String(value || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
    return raw.length === 12 ? raw.slice(0, 4) + '-' + raw.slice(4, 8) + '-' + raw.slice(8) : (raw || '—');
  }

  function formatLicenseDate(value) {
    if (!value) return '—';
    const date = new Date(String(value).replace(' ', 'T') + 'Z');
    if (!Number.isFinite(date.getTime())) return String(value);
    const pad = number => String(number).padStart(2, '0');
    return date.getFullYear() + '/' + pad(date.getMonth() + 1) + '/' + pad(date.getDate());
  }

  class LicenseView {
    constructor(options) {
      this.options = options || {};
      this.pageHost = this.options.pageHost;
      this.dialog = this.options.dialog;
      this.dialogHost = this.options.dialogHost;
      this.mode = null;
      this.member = {};
      this.cause = '';
      this.skinName = '';
      this.error = '';
      this.submitting = false;
      this.submittedAt = 0;
      this.root = document.createElement('div');
      this.root.innerHTML = [
        '<div class="license-dialog-head" data-license-dialog-head>',
        '  <div><h2 id="license-dialog-title" data-license-title>激活许可证</h2><p data-license-reason hidden></p></div>',
        '</div>',
        '<div class="license-rows">',
        '  <div class="row"><label>许可证</label><div class="ctl"><span class="license-state-value" data-license-status>未激活</span></div></div>',
        '  <div class="row" data-license-info-row hidden><label>许可证 ID</label><div class="ctl"><span class="about-info" data-license-number title="双击复制许可证 ID"></span><span data-copy-result role="status"></span></div></div>',
        '  <div class="row" data-license-expiry-row hidden><label>有效期至</label><div class="ctl"><span class="about-info" data-license-expiry></span></div></div>',
        '  <form class="row license-code-row" data-license-form novalidate>',
        '    <label for="licenseCodeInput">激活码</label>',
        '    <div class="ctl license-code-controls">',
        '      <input id="licenseCodeInput" data-license-code type="text" maxlength="80" autocomplete="off" spellcheck="false" placeholder="在此输入激活码">',
        '      <button class="btn sm" data-license-cancel type="button">取消</button>',
        '      <button class="btn sm pri" data-license-activate type="submit" disabled>激活</button>',
        '    </div>',
        '  </form>',
        '  <div class="row" data-license-actions-row hidden><label>操作</label><div class="ctl"><button class="btn sm" data-license-remove type="button">移除本机许可证</button><button class="btn sm" data-license-refresh type="button">刷新状态</button></div></div>',
        '</div>',
        '<p class="license-error" data-license-error role="alert"></p>',
      ].join('');
      this.dialogHead = this.root.querySelector('[data-license-dialog-head]');
      this.reason = this.root.querySelector('[data-license-reason]');
      this.status = this.root.querySelector('[data-license-status]');
      this.infoRow = this.root.querySelector('[data-license-info-row]');
      this.number = this.root.querySelector('[data-license-number]');
      this.expiryRow = this.root.querySelector('[data-license-expiry-row]');
      this.expiry = this.root.querySelector('[data-license-expiry]');
      this.form = this.root.querySelector('[data-license-form]');
      this.input = this.root.querySelector('[data-license-code]');
      this.errorEl = this.root.querySelector('[data-license-error]');
      this.cancelBtn = this.root.querySelector('[data-license-cancel]');
      this.activateBtn = this.root.querySelector('[data-license-activate]');
      this.actionsRow = this.root.querySelector('[data-license-actions-row]');
      this.removeBtn = this.root.querySelector('[data-license-remove]');
      this.refreshBtn = this.root.querySelector('[data-license-refresh]');
      this._bind();
    }

    _bind() {
      const result = this.root.querySelector('[data-copy-result]');
      let timer;
      this.number.addEventListener('dblclick', async () => {
        const id = this.number.textContent;
        if (!this.member.effective || !id || id === '—') return;
        const ok = await this.options.copyText(id);
        if (!this.member.effective || this.number.textContent !== id) return;
        clearTimeout(timer);
        result.textContent = ok ? '已复制' : '复制失败';
        timer = setTimeout(() => { result.textContent = ''; }, 1600);
      });
      this.input.addEventListener('input', () => {
        this.error = '';
        this._renderInputState();
      });
      this.form.addEventListener('submit', async event => {
        event.preventDefault();
        const code = this.input.value.trim();
        if (!code || this._busy()) return;
        this.error = '';
        this.submitting = true;
        this.submittedAt = Date.now();
        this._render();
        const accepted = this.options.onActivate ? await this.options.onActivate(code) : false;
        if (accepted) {
          this.input.value = '';
          this._renderInputState();
        } else {
          this.submitting = false;
          this.submittedAt = 0;
          this._render();
        }
      });
      this.cancelBtn.addEventListener('click', () => {
        if (this._busy()) return;
        this.input.value = '';
        this.error = '';
        if (this.options.onCancel) this.options.onCancel(this.mode);
      });
      this.removeBtn.addEventListener('click', () => this.options.onRemove && this.options.onRemove());
      this.refreshBtn.addEventListener('click', () => this.options.onRefresh && this.options.onRefresh());
      document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && this.mode === 'dialog' && !this._busy() && this.options.onCancel) {
          this.options.onCancel('dialog');
        }
      });
      if (this.dialog) {
        this.dialog.addEventListener('click', event => {
          if (event.target === this.dialog && !this._busy() && this.options.onCancel) this.options.onCancel('dialog');
        });
      }
    }

    _busy() {
      return this.submitting || this.member.busy === 'activate' || this.member.busy === 'sync';
    }

    _renderInputState() {
      this.activateBtn.disabled = this._busy() || !this.input.value.trim() || this.member.secure_storage === false;
      this.cancelBtn.disabled = this._busy();
      this.activateBtn.textContent = this._busy() ? '激活中…' : '激活';
    }

    setState(state) {
      this.member = Object.assign({}, state && state.member || {});
      if (this.submitting && this.member.busy !== 'activate' && Date.now() - this.submittedAt >= 200) {
        this.submitting = false;
        this.submittedAt = 0;
      }
      if (state && state.error) this.error = state.error;
      this._render();
    }

    openPage() {
      this.mode = 'page';
      this.root.className = 'license-view license-view--page';
      if (this.dialog) this.dialog.hidden = true;
      this.cause = '';
      this.skinName = '';
      this.error = '';
      this.submitting = false;
      this.submittedAt = 0;
      this.pageHost.replaceChildren(this.root);
      this._render();
      this._focus();
    }

    openForSkin(skinName) {
      this.mode = 'dialog';
      this.root.className = 'license-view license-view--dialog';
      this.cause = 'skin';
      this.skinName = String(skinName || '');
      this.error = '';
      this.submitting = false;
      this.submittedAt = 0;
      this.dialogHost.replaceChildren(this.root);
      this.dialog.hidden = false;
      this._render();
      this._focus();
    }

    leavePage() {
      if (this.mode === 'page') {
        this.root.remove();
        this.mode = null;
      }
    }

    closeDialog() {
      if (this.mode !== 'dialog') return;
      this.dialog.hidden = true;
      this.root.remove();
      this.mode = null;
      this.cause = '';
      this.error = '';
      this.submitting = false;
      this.submittedAt = 0;
    }

    setError(message) {
      this.error = String(message || '');
      this.submitting = false;
      this.submittedAt = 0;
      this._render();
    }

    _focus() {
      if (!this.member.effective || this.cause === 'skin') {
        setTimeout(() => this.input.focus(), 0);
      }
    }

    _render() {
      if (!this.mode) return;
      const effective = !!this.member.effective;
      const status = this.member.status || 'unactivated';
      const needsInput = !effective || (this.mode === 'dialog' && this.cause === 'skin');
      const busy = this._busy();
      this.dialogHead.hidden = this.mode !== 'dialog';
      const reasonVisible = this.mode === 'dialog' && this.cause === 'skin';
      this.reason.hidden = !reasonVisible;
      if (reasonVisible) {
        this.reason.textContent = effective
          ? '当前许可证未包含“' + this.skinName + '”，请输入新的许可证。激活成功后将自动应用这套皮肤。'
          : '应用“' + this.skinName + '”需要先激活许可证。激活成功后将自动下载并应用。';
      }
      this.status.textContent = effective ? '已激活' : (STATUS_LABELS[status] || '未激活');
      this.status.className = 'license-state-value' + (effective ? ' is-active' : (['expired', 'disabled', 'revoked', 'offline_expired'].includes(status) ? ' is-bad' : ' is-warn'));
      this.infoRow.hidden = !effective;
      this.expiryRow.hidden = !effective;
      if (effective) {
        this.number.textContent = formatLicenseId(this.member.license_number);
        this.expiry.textContent = formatLicenseDate(this.member.expires_at);
      }
      this.form.hidden = !needsInput;
      this.actionsRow.hidden = needsInput;
      this.removeBtn.disabled = busy;
      this.refreshBtn.disabled = busy;
      this.refreshBtn.textContent = busy ? '同步中…' : '刷新状态';
      this.errorEl.textContent = this.error || this.member.message || (this.member.secure_storage === false ? '当前系统无法使用安全凭据存储。' : '');
      this.errorEl.classList.toggle('is-visible', !!this.errorEl.textContent);
      this._renderInputState();
    }
  }

  window.JLLicenseView = LicenseView;
})();
