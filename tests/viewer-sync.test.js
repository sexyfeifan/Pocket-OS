const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function viewer(responses, { serverTime = '2026-12-31T14:59:50.000Z' } = {}) {
  const elements = new Map();
  const intervals = new Map();
  const timeouts = new Map();
  let requests = 0;
  let nextTimer = 0;
  let elapsed = 0;
  function element(id) {
    if (!elements.has(id)) {
      elements.set(id, {
        value: '', textContent: '', innerHTML: '', checked: false, classList: { toggle() {} },
        addEventListener() {}, querySelectorAll: () => [], querySelector: () => null
      });
    }
    return elements.get(id);
  }
  const streams = [];
  class EventSource {
    static CLOSED = 2;
    constructor(url) { this.url = url; this.events = new Map(); this.readyState = 1; streams.push(this); }
    addEventListener(event, fn) { this.events.set(event, fn); }
    close() { this.readyState = EventSource.CLOSED; }
    emit(event) { this.events.get(event)?.(); }
  }
  const context = vm.createContext({
    document: { hidden: false, getElementById: element, querySelector: () => null, querySelectorAll: () => [], addEventListener() {} },
    window: { addEventListener() {} },
    localStorage: { getItem: () => '{"view":"cards"}' },
    performance: { now: () => elapsed },
    PocketCalendarDownload: { bind() {} }, EventSource, innerWidth: 1200,
    setTimeout(run, delay) {
      const id = ++nextTimer;
      timeouts.set(id, { run, delay });
      return id;
    },
    clearTimeout: id => timeouts.delete(id),
    setInterval: (run, delay) => intervals.set(delay, run),
    clearInterval: delay => intervals.delete(delay),
    fetch: async url => {
      assert.equal(url, '/api/view/data');
      const next = responses[requests++];
      assert.ok(next, 'Unexpected feed request');
      return next.status ? {
        ok: false, status: next.status, headers: { get: () => next.retryAfter }
      } : {
        ok: true, json: async () => ({ version: 'fixture', serverTime, topics: next.topics })
      };
    }
  });
  for (const file of ['schedule.js', 'workflow.js', 'timeline.js', 'viewer.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context, { filename: file });
  }
  return {
    element, intervals, timeouts, stream: streams[0],
    advance: milliseconds => { elapsed += milliseconds; },
    requests: () => requests,
    async runRetry() {
      const [id, { run }] = timeouts.entries().next().value;
      timeouts.delete(id);
      run();
      await settle();
    }
  };
}

function fixture(title) {
  return {
    id: 'fictional-project', title, category: '内容', platforms: [], publishDate: '',
    productionSteps: [{ key: 'shoot', name: '拍摄', startDate: '2026-12-31', endDate: '2026-12-31' }],
    timeZone: 'Asia/Tokyo', progressionMode: 'calendar', notes: {}, preparationTasks: []
  };
}

const settle = () => new Promise(resolve => setImmediate(resolve));

test('只读看板读数据失败保留旧画面，按 Retry-After 自动重试并清除过期提示', async () => {
  const client = viewer([{ topics: [fixture('已读取项目')] }, { status: 429, retryAfter: '7' }, { topics: [fixture('新项目名称')] }]);
  await settle();
  client.stream.emit('changed');
  await settle();
  assert.match(client.element('content').innerHTML, /已读取项目/);
  assert.match(client.element('connection').textContent, /旧数据/);
  assert.equal(client.requests(), 2);
  assert.deepEqual([...client.timeouts.values()].map(timer => timer.delay), [7000]);
  await client.runRetry();
  assert.equal(client.requests(), 3);
  assert.match(client.element('content').innerHTML, /新项目名称/);
  assert.doesNotMatch(client.element('connection').textContent, /旧数据/);
});

test('东京项目跨午夜时，看板本地重绘状态，无需等服务器给出新快照', async () => {
  const client = viewer([{ topics: [fixture('跨时区拍摄')] }, { topics: [fixture('周期刷新后的项目')] }]);
  await settle();
  assert.match(client.element('content').innerHTML, /进行中/);
  client.advance(15000);
  client.intervals.get(15000)();
  assert.match(client.element('content').innerHTML, /按计划结束/);
  assert.equal(client.requests(), 1);
  client.intervals.get(60000)();
  await settle();
  assert.equal(client.requests(), 2);
  assert.match(client.element('content').innerHTML, /周期刷新后的项目/);
});
