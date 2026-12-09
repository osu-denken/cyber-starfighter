const KEY = 'cyber-rankings';
export function rankings(storage = localStorage) {
    try {
        const value = JSON.parse(storage.getItem(KEY) || '{}');
        return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    } catch { return {}; }
}
export function addRanking(key, score, kills, storage = localStorage) {
    const all = rankings(storage);
    const list = Array.isArray(all[key]) ? all[key] : [];
    const entry = {score, kills, name:'ゲスト', id:Date.now().toString(36)+Math.random().toString(36).slice(2)};
    all[key] = [...list, entry].sort((a,b)=>b.score-a.score||b.kills-a.kills).slice(0,10);
    storage.setItem(KEY, JSON.stringify(all));
    return entry;
}
export function renameRanking(key, id, name, storage = localStorage) {
    const all = rankings(storage);
    const entry = (Array.isArray(all[key]) ? all[key] : []).find(r=>r.id===id);
    if (!entry) return false;
    entry.name = name.trim().slice(0,20)||'ゲスト';
    storage.setItem(KEY, JSON.stringify(all));
    return true;
}
