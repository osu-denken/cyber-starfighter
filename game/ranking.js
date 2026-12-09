// Ranking persistence.
function rankings(){try{return JSON.parse(localStorage.getItem('cyber-rankings')||'{}')||{};}catch{return {};}}
export { rankings };
