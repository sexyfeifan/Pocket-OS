const PocketCalendarDownload = (() => {
  function bind(dialog, openButton, endpoint) {
    if (!dialog || !openButton) return;
    const form = dialog.querySelector('form');
    const start = form.elements.namedItem('from');
    const end = form.elements.namedItem('to');
    const status = form.querySelector('[role=status]');
    const download = form.querySelector('[type=submit]');
    const close = dialog.querySelector('[data-calendar-close]');

    openButton.addEventListener('click', () => {
      if (!start.value || !end.value) {
        start.value = PocketWorkflow.day();
        end.value = PocketSchedule.addDays(start.value, 90);
      }
      status.textContent = '';
      dialog.showModal();
    });
    close.addEventListener('click', () => dialog.close());

    form.addEventListener('submit', async event => {
      event.preventDefault();
      const from = start.value;
      const to = end.value;
      if (!PocketSchedule.validDate(from) || !PocketSchedule.validDate(to) || from > to) {
        status.textContent = '请选择有效日期，结束日期不能早于开始日期。';
        return;
      }
      download.disabled = true;
      status.textContent = '正在准备日历文件…';
      try {
        const params = new URLSearchParams({ from, to });
        const response = await fetch(endpoint + '?' + params);
        if (response.status === 401 || response.status === 403) {
          throw new Error('日历导出需要访问权限，请重新登录。');
        }
        if (!response.ok) {
          const data = await response.json().catch(() => null);
          throw new Error(data?.error || '日历导出失败，请稍后重试。');
        }
        if (!response.headers.get('content-type')?.startsWith('text/calendar')) {
          throw new Error('服务器没有返回日历文件，请刷新页面后重试。');
        }
        const objectUrl = URL.createObjectURL(await response.blob());
        const link = document.createElement('a');
        link.href = objectUrl;
        link.download = 'pocket-os-calendar-' + from + '.ics';
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
        status.textContent = '文件已生成。打开下载的 .ics 文件即可导入日历。';
      } catch (error) {
        status.textContent = error.message;
      } finally {
        download.disabled = false;
      }
    });
  }

  return { bind };
})();
