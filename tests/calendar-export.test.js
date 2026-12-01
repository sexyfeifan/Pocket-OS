'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { eventsForExport, toIcs } = require('../calendar-export');

test('日历不把延期、暂停和等待的原计划当成有效预约', () => {
  const range = { from: '2026-12-01', to: '2027-01-15' };
  const step = (key, name, day, exception) => ({
    key, name, startDate: day, endDate: day, ...(exception ? { exception: { kind: exception } } : {})
  });
  const topics = [{
    id: 'calendar-fixture', title: '示例项目', productionSteps: [
      step('script', '已暂停的脚本', '2026-12-04', 'paused'),
      step('shoot', '延期拍摄', '2026-12-05', 'delayed'),
      step('review', '等待反馈的审片', '2026-12-06', 'waiting'),
      step('publish', '发布', '2027-01-02')
    ], notes: { '2026-12-04': '保留管理员备注' }
  }];
  for (const includeNotes of [false, true]) {
    const events = eventsForExport(topics, range, { includeNotes });
    assert.deepEqual(events.map(event => event.stepKey), includeNotes ? ['note', 'publish'] : ['publish']);
    const ics = toIcs(events);
    assert.match(ics, /DTSTART;VALUE=DATE:20270102\r\nDTEND;VALUE=DATE:20270103/);
    assert.doesNotMatch(ics, /已暂停的脚本|延期拍摄|等待反馈的审片/);
  }
});
