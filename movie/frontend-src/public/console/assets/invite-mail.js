/**
 * 后台「邀请码」页的「邮件邀请」窗口。
 * 后台主体是编译好的文件，这个窗口单独写在这里，改起来方便。
 * 列表上方的按钮调用 window.openInviteMail(刷新列表的函数)。
 */
(function () {
  var CSS =
    '.im-mask{position:fixed;inset:0;z-index:1100;display:flex;padding:16px;overflow-y:auto;background:rgba(29,33,41,.6)}' +
    '.im-box{margin:auto;width:100%;max-width:460px;box-sizing:border-box;padding:20px 24px;border-radius:8px;background:var(--color-bg-2,#fff);color:var(--color-text-1,#1d2129);font-size:14px;line-height:1.6}' +
    '.im-box h3{margin:0 0 12px;font-size:16px}' +
    '.im-box p{margin:0 0 12px;color:var(--color-text-3,#86909c);font-size:13px;word-break:break-all}' +
    '.im-box textarea{display:block;width:100%;height:120px;box-sizing:border-box;margin:0 0 12px;padding:8px 12px;border:1px solid var(--color-border-2,#e5e6eb);border-radius:4px;background:var(--color-bg-2,#fff);color:inherit;font:inherit;resize:vertical}' +
    '.im-box textarea:focus{outline:none;border-color:#165dff}' +
    '.im-box pre{margin:0 0 12px;padding:10px 12px;border-radius:4px;background:var(--color-fill-2,#f2f3f5);font-size:13px;white-space:pre-wrap}' +
    '.im-list{margin:0 0 12px;padding:0;list-style:none;font-size:13px;word-break:break-all}' +
    '.im-ok{color:#00a870}.im-bad{color:#f53f3f}' +
    '.im-foot{display:flex;justify-content:flex-end;gap:8px}' +
    '.im-foot button{height:32px;padding:0 16px;border:0;border-radius:4px;background:var(--color-secondary,#f2f3f5);color:inherit;font-size:14px;cursor:pointer}' +
    '.im-foot .im-send{background:#165dff;color:#fff}.im-foot button:disabled{opacity:.5;cursor:default}';

  function el(tag, props, children) {
    var node = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) { node[k] = props[k]; });
    (children || []).forEach(function (c) { node.appendChild(c); });
    return node;
  }

  function request(method, body) {
    return fetch('/vip/invite-mail', {
      method: method,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + localStorage.getItem('token') },
      body: body && JSON.stringify(body)
    }).then(function (res) {
      return res.json().catch(function () { return { success: false, message: '请求失败（' + res.status + '）' }; });
    }, function () {
      return { success: false, message: '网络错误，请重试' };
    });
  }

  window.openInviteMail = function (reload) {
    var site = window.location.origin;
    var body = el('div', {}, [el('p', { textContent: '加载中…' })]);
    var send = el('button', { className: 'im-send', textContent: '发送邀请函', hidden: true });
    var close = el('button', { textContent: '关闭' });
    var mask = el('div', { className: 'im-mask' }, [
      el('style', { textContent: CSS }),
      el('div', { className: 'im-box' }, [el('h3', { textContent: '邮件邀请' }), body, el('div', { className: 'im-foot' }, [close, send])])
    ]);
    close.onclick = function () { mask.remove(); };
    document.body.appendChild(mask);

    request('GET').then(function (info) {
      body.textContent = '';
      if (!info.success) return body.appendChild(el('p', { className: 'im-bad', textContent: info.message }));
      if (!info.sender) {
        body.appendChild(el('p', { textContent: '还没有配置发件邮箱。在服务器的 .env 里加上这两行，重启 Node 后就能用：' }));
        body.appendChild(el('pre', { textContent: 'SMTP_USER=你的邮箱@qq.com\nSMTP_PASS=邮箱授权码' }));
        body.appendChild(el('p', { textContent: '授权码在邮箱网页版的设置里开启 SMTP 服务后生成，不是登录密码。' }));
        return;
      }

      var input = el('textarea', { placeholder: '收件邮箱，一行一个，一次最多 ' + info.max + ' 个' });
      var list = el('ul', { className: 'im-list' });
      body.appendChild(el('p', { textContent: '每个邮箱会收到一个专属链接，点开设好用户名和密码就能注册。' }));
      body.appendChild(input);
      body.appendChild(list);
      body.appendChild(el('p', { textContent: '从 ' + info.sender + ' 发出，链接打开的是 ' + site }));
      send.hidden = false;
      input.focus();

      send.onclick = function () {
        var emails = input.value.split(/[\s,;，；、]+/).filter(Boolean);
        send.disabled = true;
        send.textContent = '发送中…';
        list.textContent = '';
        request('POST', { emails: emails, site: site }).then(function (r) {
          send.disabled = false;
          send.textContent = '发送邀请函';
          if (!r.success) return list.appendChild(el('li', { className: 'im-bad', textContent: r.message }));
          r.results.forEach(function (x) {
            list.appendChild(el('li', { className: x.success ? 'im-ok' : 'im-bad', textContent: x.email + '：' + (x.success ? '已发出' : x.message) }));
          });
          // 没发成功的留在框里，方便重发
          input.value = r.results.filter(function (x) { return !x.success; }).map(function (x) { return x.email; }).join('\n');
          reload();
        });
      };
    });
  };
})();
