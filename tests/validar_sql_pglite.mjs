// Roda TODAS as pistas no Postgres de verdade (PGlite) contra o banco real do jogo.
// Uso (na raiz do projeto):  npm install  &&  node tests/validar_sql_pglite.mjs out/puzzles.json
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";

const arquivo = process.argv[2] ?? "out/puzzles.json";
const puzzles = JSON.parse(fs.readFileSync(arquivo, "utf8"));
const db = new PGlite();
for (const f of ["schema", "base", "gen1", "gen2", "gen3"]) {
  await db.exec(fs.readFileSync(`db/${f}.sql`, "utf8"));
}

let total = 0;
const falhas = [];
for (const dif of ["facil", "dificil"]) {
  for (const p of puzzles[dif]) {
    for (let k = 0; k < p.pistas.length; k++) {
      total++;
      const where = p.pistas.slice(0, k + 1).map((x) => x.sql).join(" AND ");
      let achados;
      try {
        achados = (await db.query(`SELECT numero FROM especies WHERE ${where}`)).rows.map((r) => r.numero);
      } catch (e) {
        falhas.push(`${dif} ${p.alvo_nome}: ERRO SQL (${e.message}) -> ${where}`);
        continue;
      }
      if (achados.length !== p.contagens[k])
        falhas.push(`${dif} ${p.alvo_nome}: esperava ${p.contagens[k]} e veio ${achados.length} -> ${where}`);
      else if (!achados.includes(p.alvo_numero))
        falhas.push(`${dif} ${p.alvo_nome}: alvo ausente do resultado -> ${where}`);
    }
  }
}
// Isca de Faro: 3 primeiras pistas + dica de nome devem isolar o alvo
for (const dif of ["facil", "dificil"]) {
  for (const p of puzzles[dif]) {
    if (!p.faro) continue;
    total++;
    const where = p.pistas.slice(0, 3).map((x) => x.sql).join(" AND ") + " AND " + p.faro.sql;
    try {
      const achados = (await db.query(`SELECT numero FROM especies WHERE ${where}`)).rows.map((r) => r.numero);
      if (achados.length !== 1 || achados[0] !== p.alvo_numero)
        falhas.push(`${dif} ${p.alvo_nome}: faro nao isola o alvo (${achados.length} resultados) -> ${where}`);
    } catch (e) {
      falhas.push(`${dif} ${p.alvo_nome}: ERRO SQL no faro (${e.message}) -> ${where}`);
    }
  }
}
console.log(`${total} verificacoes de pista no Postgres; falhas: ${falhas.length}`);
falhas.slice(0, 15).forEach((f) => console.log("  -", f));
process.exit(falhas.length ? 1 : 0);
