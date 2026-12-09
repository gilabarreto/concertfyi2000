const names = ["FISH56OCTAGON","Ramones X","Full Crate","ILUKA","Frank Carlberg","Pi’erre Bourne","Eddie 9V","ZULAN","Mack Keane","Thee Sinseers","Furnace and the Fundamentals","Grand Ole Opry","The Simon & Garfunkel Story","Them & I","Justin Jay","Dexter and The Moonrocks","John Muirhead","VALÉ","Adanna Duru","MISSIO","Drew & Ellie Holcomb","Ben Chapman","Mark Blair","Keenan TreVon","HARBOUR","GVLLOW","Emo Nite","Devon Gabriella","Parlor Greens","Pentatonix","Bilal","May Flower","Sex Mask","Leanna Firestone","Maz","Matt Hansen","mustbejohn","Winyah","Steve Michaels","Simon Doty","Niko Rubio","Pond","Mik Artistik's Ego Trip","Sam Scherdel"];
const H = { "User-Agent": "ConcertFYI/1.0 (https://concertfyi.com)" };
for (const name of names) {
  const out = [];
  for (const suffix of ["", " (band)", " (musician)", " (singer)", " (rapper)"]) {
    const t = (name.trim() + suffix).replace(/ /g, "_");
    const r = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(t)}`, { headers: H });
    if (r.status === 404) continue;
    if (!r.ok) { out.push(`${suffix||"·"}: HTTP ${r.status}`); continue; }
    const d = await r.json();
    out.push(`${suffix||"·"}: [${d.type}] "${d.title}" desc="${d.description||""}" s1="${(d.extract||"").split(". ")[0].slice(0,140)}"`);
    await new Promise(r => setTimeout(r, 200));
  }
  console.log(`\n## ${name}\n  ` + (out.join("\n  ") || "(nenhuma página)"));
}
// também: o que a nossa API responde para alguns
for (const a of ["Pentatonix","Bilal","Pond","Missio"]) { const r = await fetch(`https://api.concertfyi.com/api/wikipedia?artist=${encodeURIComponent(a)}`); const j = await r.json().catch(()=>({})); console.log(`API ${a}: ${r.status} title=${j.title||""} extract=${(j.extract||"").length}`); }
