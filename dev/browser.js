// Only injected by dev/browser.py. Never expose the device token to the page.
window.JLSPreview = (() => {
  const label = document.querySelector('.logo b');
  label.textContent = '浏览器联调';
  const summary = document.querySelector('.about-meta span');
  const warning = '真实激活会占用设备名额，停止服务后需重新输入激活码。';
  summary.textContent = warning;
  const actions = { refresh_skins: 'catalog', activate_code: 'activate', refresh_license: 'sync', remove_local_license: 'remove' };

  async function request(action, code) {
    const response = await fetch('/preview', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, code }), signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error('联调服务不可用');
    return response.json();
  }

  return {
    async state(base) {
      try {
        const data = await request('state');
        const member = data.member;
        summary.textContent = member.effective
          ? [member.level_name, '设备 ' + member.used_devices + '/' + member.max_devices,
             '授权皮肤 ' + member.allowed_skin_ids.length + ' 款'].filter(Boolean).join(' · ')
          : warning;
        const error = data.skin_service.error;
        label.textContent = error ? '商城同步失败' : '浏览器联调';
        label.title = error || '商城仅展示目录和权限，安装请使用 Windows 客户端';
        return JSON.stringify({ ...base, ...data });
      } catch {
        label.textContent = '联调服务离线';
        throw new Error('请重新启动本地联调服务');
      }
    },
    call(name, code) {
      if (name === 'set_motion_effect') {
        window.alert('浏览器仅验证商城展示和权限，下载应用皮肤请使用 Windows 客户端。');
        return Promise.resolve('ok');
      }
      if (!Object.hasOwn(actions, name)) return null;
      if (name === 'activate_code' && !window.confirm(
        '将向服务器提交真实激活码，可能占用一个设备名额并开始计时。\n停止服务不会释放名额。建议使用测试码，确认激活？'
      )) return Promise.resolve(JSON.stringify({ started: false, message: '已取消，激活码未提交。' }));
      return request(actions[name], code).then(result => JSON.stringify(result));
    },
  };
})();
