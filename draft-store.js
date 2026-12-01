// A browsing document writes only its own record. Session storage points to the previous
// document on reload, while local storage preserves drafts after closing or crashing a tab.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PocketDraftStore = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const prefix = 'pocket_os_draft_v2:';
  const sessionKey = 'pocket_os_draft_session';
  const legacyKey = 'pocket_os_pending';
  const idleLimit = 5 * 60_000;
  const pending = data => (Array.isArray(data?.topics) && data.topics.length > 0) || !!data?.settings;

  function create(local, session, { id, navigation, now = Date.now }) {
    const ownKey = prefix + id;
    let previousId = null;
    try {
      previousId = session?.getItem(sessionKey);
      session?.setItem(sessionKey, id);
    } catch {}

    function read(key) {
      try {
        const raw = local.getItem(key);
        if (!raw) return null;
        const data = JSON.parse(raw);
        const record = key === legacyKey ? { payload: data, closed: true } : data;
        return pending(record.payload) ? { ...record, key, raw } : null;
      } catch { return null; }
    }

    function save(payload, closed = false) {
      try {
        if (pending(payload)) local.setItem(ownKey, JSON.stringify({ payload, closed, at: now() }));
        else local.removeItem(ownKey);
        return true;
      } catch { return false; }
    }

    function fromReload() {
      if (navigation !== 'reload' || !previousId || previousId === id) return null;
      const record = read(prefix + previousId);
      // A duplicated tab may inherit the session pointer. Its still-active source
      // draft is never replayed, even if the duplicated tab is subsequently reloaded.
      return record?.closed ? record : null;
    }

    function recoverable() {
      const records = [];
      try {
        const legacy = read(legacyKey);
        if (legacy) records.push(legacy);
        for (let i = 0; i < local.length; i++) {
          const key = local.key(i);
          if (!key?.startsWith(prefix) || key === ownKey) continue;
          const record = read(key);
          if (record && (record.closed || now() - record.at > idleLimit)) records.push(record);
        }
      } catch {}
      return records.sort((a, b) => (b.at || 0) - (a.at || 0));
    }

    function finishRecovery(record) {
      try {
        if (local.getItem(record.key) === record.raw) local.removeItem(record.key);
      } catch {}
    }

    return { ownKey, current: () => read(ownKey), save, fromReload, recoverable, finishRecovery };
  }

  return { create };
});
