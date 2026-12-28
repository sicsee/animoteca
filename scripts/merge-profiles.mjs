// Merge de perfis: conta = uma biblioteca só (2026-12-27).
// Uso: node --env-file=.env scripts/merge-profiles.mjs [--dry-run|--apply] [--user-id=<id>]
// - Backup lógico em tabelas backup_20261227_* (criadas uma vez, nunca sobrescritas).
// - Canônico = perfil mais antigo da conta; demais são fundidos nele e removidos.
// - Conflitos: status mais avançado (concluído>assistindo>pausado>quero assistir>dropado),
//   maior nota, review mais longa, favorito preservado (teto 3), Top10 unido (teto 10),
//   tags unidas por nome normalizado, datas coerentes (início mais cedo, conclusão mais cedo).
import pg from "pg";

const apply = process.argv.includes("--apply");
const userFilter = process.argv.find(a => a.startsWith("--user-id="))?.split("=")[1] ?? null;
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
const q = (sql, params=[]) => client.query(sql, params).then(r => r.rows);
const RANK = { COMPLETED:5, WATCHING:4, PAUSED:3, WATCHLIST:2, DROPPED:1 };
const TABLES = ["profiles","anime_list_entries","anime_ratings","anime_top10_items","profile_tags","anime_entry_tags","saved_anime_lists","episode_progress"];

async function counts(userId) {
  const one = async (sql) => Number((await q(sql,[userId]))[0].n);
  return {
    profiles: await one(`SELECT count(*) n FROM profiles WHERE "userId"=$1`),
    entries: await one(`SELECT count(*) n FROM anime_list_entries e JOIN profiles p ON p.id=e."profileId" WHERE p."userId"=$1`),
    distinctEntryAnimes: await one(`SELECT count(DISTINCT e."animeId") n FROM anime_list_entries e JOIN profiles p ON p.id=e."profileId" WHERE p."userId"=$1`),
    ratings: await one(`SELECT count(*) n FROM anime_ratings r JOIN profiles p ON p.id=r."profileId" WHERE p."userId"=$1`),
    distinctRatingAnimes: await one(`SELECT count(DISTINCT r."animeId") n FROM anime_ratings r JOIN profiles p ON p.id=r."profileId" WHERE p."userId"=$1`),
    favorites: await one(`SELECT count(*) n FROM anime_ratings r JOIN profiles p ON p.id=r."profileId" WHERE p."userId"=$1 AND r."isFavorite"`),
    distinctFavoriteAnimes: await one(`SELECT count(DISTINCT r."animeId") n FROM anime_ratings r JOIN profiles p ON p.id=r."profileId" WHERE p."userId"=$1 AND r."isFavorite"`),
    top10: await one(`SELECT count(*) n FROM anime_top10_items t JOIN profiles p ON p.id=t."profileId" WHERE p."userId"=$1`),
    distinctTop10Animes: await one(`SELECT count(DISTINCT t."animeId") n FROM anime_top10_items t JOIN profiles p ON p.id=t."profileId" WHERE p."userId"=$1`),
    tags: await one(`SELECT count(*) n FROM profile_tags t JOIN profiles p ON p.id=t."profileId" WHERE p."userId"=$1`),
    distinctTags: await one(`SELECT count(DISTINCT t."normalizedName") n FROM profile_tags t JOIN profiles p ON p.id=t."profileId" WHERE p."userId"=$1`),
    entryTags: await one(`SELECT count(*) n FROM anime_entry_tags et JOIN anime_list_entries e ON e.id=et."entryId" JOIN profiles p ON p.id=e."profileId" WHERE p."userId"=$1`),
    savedLists: await one(`SELECT count(*) n FROM saved_anime_lists s JOIN profiles p ON p.id=s."profileId" WHERE p."userId"=$1`),
    distinctSavedLists: await one(`SELECT count(DISTINCT s."listSlug") n FROM saved_anime_lists s JOIN profiles p ON p.id=s."profileId" WHERE p."userId"=$1`),
    progress: await one(`SELECT count(*) n FROM episode_progress ep JOIN profiles p ON p.id=ep."profileId" WHERE p."userId"=$1`),
    distinctProgressEpisodes: await one(`SELECT count(DISTINCT ep."episodeId") n FROM episode_progress ep JOIN profiles p ON p.id=ep."profileId" WHERE p."userId"=$1`),
  };
}

const accounts = await q(`SELECT "userId", count(*)::int n FROM profiles WHERE "userId" IS NOT NULL ${userFilter ? `AND "userId"=$1` : ""} GROUP BY "userId" ORDER BY min("createdAt")`, userFilter ? [userFilter] : []);
console.log(`modo=${apply ? "APPLY" : "DRY-RUN"} contas=${accounts.length}`);
const before = [];
for (const [i,a] of accounts.entries()) { const c = await counts(a.userId); before.push(c); console.log(`conta#${i+1} antes`, JSON.stringify(c)); }
const orphans = await q(`SELECT count(*)::int n FROM profiles WHERE "userId" IS NULL`);
console.log("perfis sem conta (intocados):", orphans[0].n);
if (!apply) { await client.end(); process.exit(0); }

// Backup uma única vez
for (const t of TABLES) {
  const exists = (await q(`SELECT to_regclass($1) IS NOT NULL AS e`, [`backup_20261227_${t}`]))[0].e;
  if (!exists) { await q(`CREATE TABLE backup_20261227_${t} AS SELECT * FROM ${t}`); console.log("backup criado:", `backup_20261227_${t}`); }
  else console.log("backup já existe (mantido):", `backup_20261227_${t}`);
}

await q("BEGIN");
try {
  for (const a of accounts) {
    const profiles = await q(`SELECT * FROM profiles WHERE "userId"=$1 ORDER BY "createdAt" ASC`, [a.userId]);
    if (profiles.length <= 1) continue;
    const canon = profiles[0], others = profiles.slice(1), otherIds = others.map(p=>p.id);
    // identidade/preferências: canônico manda; preenche vazios com o primeiro não-vazio
    const fill = (field) => canon[field] ?? others.find(p=>p[field])?.[field] ?? null;
    await q(`UPDATE profiles SET "avatarUrl"=$2, bio=$3, "bannerUrl"=$4 WHERE id=$1`, [canon.id, fill("avatarUrl"), fill("bio"), fill("bannerUrl")]);

    // Snapshot entryTags antes de apagar entries duplicadas (cascade levaria os links)
    const linkSnapshot = await q(`SELECT et."entryId", t."normalizedName" FROM anime_entry_tags et JOIN profile_tags t ON t.id=et."tagId" JOIN anime_list_entries e ON e.id=et."entryId" WHERE e."profileId" = ANY($1)`, [[canon.id, ...otherIds]]);
    // Entries: funde por anime
    const entries = await q(`SELECT * FROM anime_list_entries WHERE "profileId" = ANY($1) ORDER BY "createdAt" ASC`, [[canon.id, ...otherIds]]);
    const byAnime = new Map();
    for (const e of entries) { const l = byAnime.get(e.animeId) ?? []; l.push(e); byAnime.set(e.animeId, l); }
    const entryRemap = new Map(); // entry removida -> entry mantida
    for (const list of byAnime.values()) {
      const kept = list.find(e=>e.profileId===canon.id) ?? list[0];
      const status = list.reduce((best,e)=> RANK[e.status] > RANK[best] ? e.status : best, kept.status);
      const started = list.map(e=>e.startedAt).filter(Boolean).sort((x,y)=>x-y)[0] ?? null;
      const completed = status==="COMPLETED" ? (list.map(e=>e.completedAt).filter(Boolean).sort((x,y)=>x-y)[0] ?? null) : null;
      const created = list.map(e=>e.createdAt).sort((x,y)=>x-y)[0];
      const updated = list.map(e=>e.updatedAt).sort((x,y)=>y-x)[0];
      for (const e of list) if (e.id!==kept.id) { entryRemap.set(e.id, kept.id); await q(`DELETE FROM anime_list_entries WHERE id=$1`,[e.id]); }
      await q(`UPDATE anime_list_entries SET "profileId"=$2, status=$3, "startedAt"=$4, "completedAt"=$5, "createdAt"=$6, "updatedAt"=$7 WHERE id=$1`,
        [kept.id, canon.id, status, started, completed, created, updated]);
    }
    // Tags: une por normalizedName (canônica preferida), remapeia entryTags
    const tags = await q(`SELECT * FROM profile_tags WHERE "profileId" = ANY($1) ORDER BY "createdAt" ASC`, [[canon.id, ...otherIds]]);
    const tagByNorm = new Map();
    for (const t of tags) {
      const existing = tagByNorm.get(t.normalizedName);
      if (!existing) { tagByNorm.set(t.normalizedName, t); if (t.profileId!==canon.id) await q(`UPDATE profile_tags SET "profileId"=$2 WHERE id=$1`,[t.id,canon.id]); }
      else {
        const links = await q(`SELECT "entryId" FROM anime_entry_tags WHERE "tagId"=$1`,[t.id]);
        for (const l of links) {
          const entryId = entryRemap.get(l.entryId) ?? l.entryId;
          await q(`INSERT INTO anime_entry_tags ("entryId","tagId","createdAt") VALUES ($1,$2,now()) ON CONFLICT DO NOTHING`,[entryId, existing.id]);
        }
        await q(`DELETE FROM profile_tags WHERE id=$1`,[t.id]);
      }
    }
    // Restaura links do snapshot já remapeados (entry mantida + tag canônica)
    for (const l of linkSnapshot) {
      const entryId = entryRemap.get(l.entryId) ?? l.entryId;
      const tag = tagByNorm.get(l.normalizedName);
      if (tag) await q(`INSERT INTO anime_entry_tags ("entryId","tagId","createdAt") VALUES ($1,$2,now()) ON CONFLICT DO NOTHING`,[entryId, tag.id]);
    }
    // Ratings: funde por anime
    const ratings = await q(`SELECT * FROM anime_ratings WHERE "profileId" = ANY($1)`, [[canon.id, ...otherIds]]);
    const rByAnime = new Map();
    for (const r of ratings) { const l=rByAnime.get(r.animeId)??[]; l.push(r); rByAnime.set(r.animeId,l); }
    for (const list of rByAnime.values()) {
      const kept = list.find(r=>r.profileId===canon.id) ?? list[0];
      const rating = list.map(r=>r.rating==null?null:Number(r.rating)).filter(v=>v!=null);
      const review = list.map(r=>r.review).filter(Boolean).sort((x,y)=>y.length-x.length)[0] ?? null;
      const fav = list.some(r=>r.isFavorite);
      const updated = list.map(r=>r.updatedAt).sort((x,y)=>y-x)[0];
      for (const r of list) if (r.id!==kept.id) await q(`DELETE FROM anime_ratings WHERE id=$1`,[r.id]);
      await q(`UPDATE anime_ratings SET "profileId"=$2, rating=$3, review=$4, "isFavorite"=$5, "updatedAt"=$6 WHERE id=$1`,
        [kept.id, canon.id, rating.length?Math.max(...rating):null, review, fav, updated]);
    }
    // Favoritos teto 3: maior nota, depois mais recente
    const favs = await q(`SELECT id FROM anime_ratings WHERE "profileId"=$1 AND "isFavorite" ORDER BY rating DESC NULLS LAST, "updatedAt" DESC`,[canon.id]);
    for (const f of favs.slice(3)) await q(`UPDATE anime_ratings SET "isFavorite"=false WHERE id=$1`,[f.id]);
    // Top10: une por anime (melhor rank), teto 10, re-rank
    const top = await q(`SELECT * FROM anime_top10_items WHERE "profileId" = ANY($1) ORDER BY rank ASC, "createdAt" ASC`, [[canon.id, ...otherIds]]);
    const seen = new Set(), finalTop = [];
    for (const t of top) if (!seen.has(t.animeId)) { seen.add(t.animeId); finalTop.push(t); }
    await q(`DELETE FROM anime_top10_items WHERE "profileId" = ANY($1)`, [[canon.id, ...otherIds]]);
    for (const [i,t] of finalTop.slice(0,10).entries())
      await q(`INSERT INTO anime_top10_items (id,"profileId","animeId",rank,"createdAt") VALUES ($1,$2,$3,$4,$5)`,[t.id,canon.id,t.animeId,i+1,t.createdAt]);
    // Listas salvas: une por slug
    await q(`DELETE FROM saved_anime_lists s WHERE s."profileId" = ANY($2) AND EXISTS (SELECT 1 FROM saved_anime_lists c WHERE c."profileId"=$1 AND c."listSlug"=s."listSlug")`,[canon.id, otherIds]);
    await q(`UPDATE saved_anime_lists SET "profileId"=$1 WHERE "profileId" = ANY($2)`,[canon.id, otherIds]);
    // Progresso: une por episódio (mais cedo)
    const prog = await q(`SELECT * FROM episode_progress WHERE "profileId" = ANY($1) ORDER BY "watchedAt" ASC`, [[canon.id, ...otherIds]]);
    const seenEp = new Set();
    for (const p of prog) {
      if (seenEp.has(p.episodeId)) await q(`DELETE FROM episode_progress WHERE id=$1`,[p.id]);
      else { seenEp.add(p.episodeId); if (p.profileId!==canon.id) await q(`UPDATE episode_progress SET "profileId"=$2 WHERE id=$1`,[p.id,canon.id]); }
    }
    // Remove perfis fundidos (tudo já movido)
    await q(`DELETE FROM profiles WHERE id = ANY($1)`,[otherIds]);
    console.log(`conta fundida: ${profiles.length} perfis -> 1`);
  }
  await q("COMMIT");
} catch (e) { await q("ROLLBACK"); throw e; }

for (const [i,a] of accounts.entries()) {
  const c = await counts(a.userId), b = before[i];
  console.log(`conta#${i+1} depois`, JSON.stringify(c));
  const checks = [
    ["profiles=1", c.profiles===1],
    ["entries=distintos", c.entries===b.distinctEntryAnimes],
    ["ratings=distintos", c.ratings===b.distinctRatingAnimes],
    ["favorites<=3 e preservados até o teto", c.favorites===Math.min(3,b.distinctFavoriteAnimes)],
    ["top10=distintos até 10", c.top10===Math.min(10,b.distinctTop10Animes)],
    ["tags=distintas", c.tags===b.distinctTags],
    ["savedLists=distintas", c.savedLists===b.distinctSavedLists],
    ["progress=distintos", c.progress===b.distinctProgressEpisodes],
  ];
  for (const [name,ok] of checks) console.log(`  ${ok?"OK":"FALHOU"} ${name}`);
  if (checks.some(([,ok])=>!ok)) process.exitCode = 1;
}
await client.end();
