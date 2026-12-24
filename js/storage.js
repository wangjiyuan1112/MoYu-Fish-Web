// 三份按时间轮换的本机快照。损坏的主档永远不进入备份队列。
'use strict';
window.AQStorage = function createStorage(key, valid) {
  const backupKey = key + ':backups';
  const parse = (raw) => {
    try {
      const data = JSON.parse(raw);
      return valid(data) ? data : null;
    } catch { return null; }
  };
  function backups() {
    let list;
    try { list = JSON.parse(localStorage.getItem(backupKey)); } catch { return []; }
    return Array.isArray(list) ? list.filter(valid).slice(0, 3) : [];
  }
  function read() {
    const raw = localStorage.getItem(key);
    const data = parse(raw);
    if (data) return { data };
    const previous = backups()[0];
    if (previous) return { data: previous, recovered: true };
    if (raw != null) throw new Error('主存档无法读取');
    return { data: null };
  }
  function write(data, forceSnapshot = false) {
    if (!valid(data)) throw new Error('存档校验未通过');
    const previous = localStorage.getItem(key);
    if (window.AQTabs && !window.AQTabs.check(previous)) throw new Error('本页已停止写入存档');
    const old = parse(previous);
    if (old) {
      const list = backups();
      if (forceSnapshot || !list.length || (old.lastSeen || 0) - (list[0].lastSeen || 0) >= 60000) {
        localStorage.setItem(backupKey, JSON.stringify([old, ...list].slice(0, 3)));
      }
    }
    const raw = JSON.stringify(data);
    localStorage.setItem(key, raw);
    window.AQTabs?.committed(raw);
  }
  const eventsKey = key + ':events';
  function events() {
    try { return JSON.parse(localStorage.getItem(eventsKey)).filter(valid).slice(0,3); }
    catch { return []; }
  }
  function checkpoint(data,event) {
    if (window.AQTabs && !window.AQTabs.check(localStorage.getItem(key))) return;
    if (!valid(data)) throw new Error('无效快照');
    localStorage.setItem(eventsKey,JSON.stringify([{...data,event},...events()].slice(0,3)));
  }
  function history() {
    return [...events(),...backups()].sort((a,b)=>b.lastSeen-a.lastSeen);
  }
  return { parse, read, write, backups, history, checkpoint };
};
