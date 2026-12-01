// The upstream schedule ID identifies a dated notice, not the whole campaign.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./schedule'));
  else root.PocketCanbox = factory(root.PocketSchedule);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (schedule) {
  const roles = ['director', 'photographer', 'production', 'rd', 'operational', 'audio', 'business'];
  const text = value => typeof value === 'string' ? value.trim() : '';
  const unique = values => [...new Set(values.filter(Boolean))];
  const list = value => Array.isArray(value) ? value.map(text) : [];
  const rolesFrom = value => text(value).split(/[,，、]/).map(text);

  function sourceAddress(value) {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
      throw new Error('请输入有效的通告系统地址');
    }
    return url.origin + url.pathname.replace(/\/+$/, '');
  }

  function groupToken(name, type) { return JSON.stringify([name, type]); }
  function noticeRef(entry) {
    return entry.id
      ? 'notice:' + entry.id
      : 'legacy:' + JSON.stringify([entry.date, entry.name, entry.type, entry.location, entry.advertiserNo]);
  }
  function campaignRef(entry) {
    return entry.advertiserNo ? 'campaign:' + JSON.stringify([entry.advertiserNo, entry.name, entry.type]) : '';
  }

  function buildCandidate(entries, sourceUrl) {
    const first = entries[0];
    const dates = unique(entries.map(entry => entry.date)).sort();
    const segments = [];
    for (const date of dates) {
      const last = segments.at(-1);
      if (last && schedule.addDays(last.end, 1) === date) last.end = date;
      else segments.push({ start: date, end: date });
    }
    return {
      name: first.name, type: first.type, dates, segments, shootDate: dates[0],
      dayCount: dates.length, segmentCount: segments.length, sourceUrl,
      sourceRefs: unique(entries.flatMap(entry => [noticeRef(entry), campaignRef(entry)])),
      locations: unique(entries.map(entry => entry.location)),
      location: unique(entries.map(entry => entry.location)).join(' / '),
      advertiserNo: unique(entries.map(entry => entry.advertiserNo))[0] || '',
      isAdvertiser: entries.some(entry => entry.isAdvertiser === true),
      laodao: entries.some(entry => entry.laodao === true),
      platforms: unique(entries.flatMap(entry => list(entry.platforms))),
      orientations: unique(entries.flatMap(entry => list(entry.orientations))),
      ...Object.fromEntries(roles.map(role => [role, unique(entries.flatMap(entry => rolesFrom(entry[role]))).join(', ')])),
      entries
    };
  }

  function candidates(payload, url) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('通告数据格式无效');
    const sourceUrl = sourceAddress(url);
    const groups = new Map();
    let counter = 0;
    for (const [date, rows] of Object.entries(payload)) {
      if (!schedule.validDate(date) || !Array.isArray(rows)) continue;
      for (const row of rows) {
        if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
        const entry = { ...row, date, id: text(row.id), name: text(row.name) || text(row.title) || '未命名',
          type: text(row.type), location: text(row.location), advertiserNo: text(row.advertiserNo) };
        const key = campaignRef(entry) || 'separate:' + counter++;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(entry);
      }
    }
    const output = [...groups.values()].map(entries => buildCandidate(entries, sourceUrl));
    const nameCounts = new Map();
    for (const candidate of output) {
      const key = groupToken(candidate.name, candidate.type);
      nameCounts.set(key, (nameCounts.get(key) || 0) + 1);
    }
    return output.map(candidate => ({
      ...candidate,
      hasSameName: nameCounts.get(groupToken(candidate.name, candidate.type)) > 1
    }));
  }

  function combine(selected) {
    if (selected.length < 2) throw new Error('请勾选至少两条需要合并的同名通告');
    const first = selected[0];
    if (selected.some(item => item.sourceUrl !== first.sourceUrl || item.name !== first.name || item.type !== first.type)) {
      throw new Error('只可合并同一通告系统中名称与类型相同的通告');
    }
    if (unique(selected.map(item => item.advertiserNo)).length > 1) {
      throw new Error('所选通告属于不同商单，请分别导入');
    }
    return buildCandidate(selected.flatMap(item => item.entries), first.sourceUrl);
  }

  function existingBinding(topics, candidate, exceptId = '') {
    if (!candidate.sourceUrl || !candidate.sourceRefs?.length) return undefined;
    const incoming = new Set(candidate.sourceRefs);
    return topics.find(topic => {
      const binding = topic.canboxImport;
      return topic.id !== exceptId && binding?.sourceUrl === candidate.sourceUrl &&
        Array.isArray(binding.sourceRefs) && binding.sourceRefs.some(ref => incoming.has(ref));
    });
  }

  function possibleLegacyBinding(topics, candidate) {
    return topics.find(topic => {
      const binding = topic.canboxImport;
      if (!binding || Array.isArray(binding.sourceRefs) || topic.title !== candidate.name) return false;
      if (binding.advertiserNo && candidate.advertiserNo) return binding.advertiserNo === candidate.advertiserNo;
      if (binding.type && candidate.type && binding.type !== candidate.type) return false;
      const dates = Array.isArray(binding.dates) ? binding.dates : [];
      return candidate.dates.some(date => dates.includes(date));
    });
  }

  return { sourceAddress, candidates, combine, existingBinding, possibleLegacyBinding };
});
