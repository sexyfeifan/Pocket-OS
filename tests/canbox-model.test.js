'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Canbox = require('../canbox-model');
const url = 'https://canbox.example.invalid/schedules/';
const notice = (id, advertiserNo = '', location = '摄影棚') => ({
  id, name: '同名视频项目', type: '视频', advertiserNo, location
});

test('同名的不同商单分开，真实分段只在同一商单中组合', () => {
  const list = Canbox.candidates({
    '2026-12-02': [notice('row-a', 'A001')],
    '2026-12-03': [notice('row-b', 'A001'), notice('row-c', 'B002', '外景')],
    '2027-01-02': [notice('row-d', 'A001')],
    '2027-02-30': [notice('invalid', 'A001')]
  }, url);
  assert.equal(list.length, 2);
  assert.deepEqual(list[0].segments, [
    { start: '2026-12-02', end: '2026-12-03' },
    { start: '2027-01-02', end: '2027-01-02' }
  ]);
  assert.deepEqual(list[1].dates, ['2026-12-03']);
  assert.equal(list[1].location, '外景');
  assert.equal(list[0].hasSameName, true);
  assert.throws(() => Canbox.combine(list), /不同商单/);
});

test('无可核对商单号的同名通告保持独立，用户确认后才能组合', () => {
  const list = Canbox.candidates({
    '2026-12-02': [notice('row-a')],
    '2026-12-04': [notice('row-b', '', '外景')]
  }, url);
  assert.equal(list.length, 2);
  assert(list.every(item => item.hasSameName));
  const combined = Canbox.combine(list);
  assert.deepEqual(combined.dates, ['2026-12-02', '2026-12-04']);
  assert.deepEqual(combined.sourceRefs.sort(), ['notice:row-a', 'notice:row-b']);
  assert.equal(combined.location, '摄影棚 / 外景');
});

test('用通告来源引用识别重复，允许已有绑定项目更新自身', () => {
  const [first] = Canbox.candidates({ '2026-12-02': [notice('row-a', 'A001')] }, url);
  const topic = { id: 'bound', title: first.name, canboxImport: { sourceUrl: first.sourceUrl, sourceRefs: first.sourceRefs } };
  const [moved] = Canbox.candidates({ '2026-12-18': [notice('row-a', 'A001')] }, url);
  assert.equal(Canbox.existingBinding([topic], moved), topic);
  assert.equal(Canbox.existingBinding([topic], moved, 'bound'), undefined);
  assert.equal(Canbox.existingBinding([topic], { ...moved, sourceUrl: 'https://another.example.invalid' }), undefined);
  const legacy = { title: first.name, canboxImport: { advertiserNo: 'A001', dates: ['2026-12-02'] } };
  assert.equal(Canbox.possibleLegacyBinding([legacy], moved), legacy);
});
