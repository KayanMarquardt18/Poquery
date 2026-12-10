// Teste de ponta a ponta: um "jogador robo" joga o PoQuery num navegador real.
// Uso (na raiz do projeto, com o site servido em http://localhost:8000/):
//   python scripts/gerar_pistas.py data/pokemon.csv 3 --export out/puzzles.json
//   (cd web && python -m http.server 8000) &
//   node tests/e2e_jogo.cjs
const { chromium } = require("playwright");
const fs = require("fs");

const URL = process.env.POQUERY_URL || "http://localhost:8000/";
const puzzles = JSON.parse(fs.readFileSync("out/puzzles.json", "utf8"));
let falhas = 0, passou = 0;

function ok(cond, nome, detalhe = "") {
  if (cond) { passou++; console.log("  ok   ", nome); }
  else { falhas++; console.log("  FALHA", nome, detalhe); }
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const erros = [];
  page.on("pageerror", (e) => erros.push("pageerror: " + e.message));
  page.on("console", (m) => { if (m.type() === "error") erros.push("console: " + m.text()); });

  const msg = async () => (await page.textContent("#mensagem")).trim();
  const inv = async () => ({
    isca: Number(await page.textContent("#status .chip:nth-child(1) b")),
    faro: Number(await page.textContent("#status .chip:nth-child(2) b")),
    pokedex: (await page.textContent("#status .chip:nth-child(3) b")).trim(),
  });
  const chances = async () => {
    const el = await page.$(".chances");
    return el ? Number(await el.getAttribute("data-chances")) : null;
  };
  async function rodar(sql) {
    await page.evaluate(() => { document.querySelector("#mensagem").textContent = ""; });
    await page.fill("#editor", sql);
    await page.click("#btn-executar");
    await page.waitForFunction(() => document.querySelector("#mensagem").textContent.trim() !== "", null, { timeout: 15000 });
    return msg();
  }
  async function pistasNaTela() {
    return page.$$eval(".pistas li", (lis) => lis.map((li) => ({
      faro: li.classList.contains("faro"), bloqueada: li.classList.contains("bloqueada"),
      texto: li.childNodes[1] ? li.childNodes[1].textContent : "",
    })));
  }
  function acharPuzzle(dif, textos) {
    return puzzles[dif].find((p) => textos.every((t, i) => p.pistas[i].texto === t));
  }
  const where = (pistas) => pistas.map((p) => p.sql).join(" AND ");
  const ERRADA = "SELECT numero, nome FROM especies WHERE tipo1 = 'inexistente'";

  console.log("Abrindo o jogo e montando o banco no navegador...");
  await page.goto(URL);
  await page.waitForSelector("#jogo:not([hidden])", { timeout: 180000 });
  await page.screenshot({ path: "out/shot-0-menu.png", fullPage: true });
  ok((await page.locator("#tela-menu .modulo").count()) === 3, "menu mostra 3 modulos");
  ok(await page.locator("#btn-menu").isHidden(), "botao Menu escondido no menu");

  // Guia: introducao em baloes
  ok(await page.locator("#guia-menu .balao").textContent().then((t) => t.includes("Kayan")), "guia se apresenta no menu");
  await page.screenshot({ path: "out/shot-5-guia.png" });
  let cliques = 0;
  while (await page.locator("#guia-proximo").textContent() === "Próximo" && cliques < 10) { await page.click("#guia-proximo"); cliques++; }
  ok(cliques === 4, "introducao tem 5 falas", String(cliques));
  await page.click("#guia-proximo");
  ok(await page.locator("#guia-reouvir").isVisible(), "apos a intro aparece 'Ouvir a introducao'");

  // Lab (stub)
  await page.click('#tela-menu [data-ir="lab"]');
  ok(await page.locator("#tela-lab").isVisible(), "abre o Laboratorio");
  await page.screenshot({ path: "out/shot-3-lab.png", fullPage: true });
  await page.click("#btn-menu");
  ok(await page.locator("#tela-menu").isVisible(), "botao Menu volta ao menu");

  // Livro
  await page.click('#tela-menu [data-ir="livro"]');
  ok(await page.locator("#tela-livro .secao-livro").count() >= 10, "livro lista as secoes");
  await page.fill("#livro-busca", "between");
  await page.waitForTimeout(200);
  const visiveis = await page.locator("#tela-livro .secao-livro:visible").count();
  ok(visiveis >= 1 && visiveis < 12, "busca filtra as secoes", String(visiveis));
  await page.fill("#livro-busca", "");
  await page.locator("#tela-livro .objetivo").first().click();
  await page.waitForTimeout(200);
  await page.screenshot({ path: "out/shot-4-livro.png", fullPage: true });
  await page.locator("#tela-livro .secao-livro[open] button", { hasText: "Levar o exemplo" }).first().click();
  ok(await page.locator("#tela-capturar").isVisible(), "Levar exemplo abre o terminal");
  ok((await page.inputValue("#editor")).trim().length > 5, "exemplo foi colocado no terminal");
  await page.fill("#editor", "");

  await page.screenshot({ path: "out/shot-1-mapa.png" });
  ok(true, "banco montado e mapa exibido");
  await page.click("#guia-dica");
  ok((await page.textContent("#guia-jogo .balao")).includes("local"), "guia da dica no mapa");
  let i0 = await inv();
  ok(i0.isca === 3 && i0.faro === 0, "inventario inicial: 3 iscas de pesquisa, 0 de faro", JSON.stringify(i0));
  ok(!(await page.textContent("body")).toLowerCase().includes("pokébola"), "nao ha mais pokebolas na tela");

  /* ---------- FACIL ---------- */
  console.log("\nFacil:");
  await page.click(".local >> nth=0");
  await page.waitForSelector(".pistas");
  let tela = await pistasNaTela();
  ok(tela.length === 3, "3 pistas na tela");
  ok((await chances()) === 5, "comeca com 5 chances");
  const pf = acharPuzzle("facil", tela.map((t) => t.texto));
  ok(!!pf, "pistas da tela existem no gerador");
  const estado1 = await page.evaluate(() => window.__poquery.estado.puzzle.n);
  ok(estado1 === pf.alvo_numero, "alvo da tela e o do gerador");
  const localId = await page.evaluate(() => window.__poquery.estado.local.id);

  let m = await rodar(`SELECT numero, nome FROM especies WHERE ${pf.pistas[0].sql}`);
  ok(/Ainda h/.test(m) && (await chances()) === 5, "so a 1a pista: ha candidatas e NAO gasta chance", m);
  m = await rodar("SELECT hp FROM especies LIMIT 3");
  ok(/numero. ou .nome/.test(m) && (await chances()) === 5, "sem numero/nome pede para incluir, sem custo", m);
  m = await rodar("SELECT numero, nome FROM especies LIMIT 3");
  ok((await chances()) === 5, "explorar sem WHERE e livre");
  m = await rodar("SELECT FROM FROM especies");
  ok(/Erro no SQL/.test(m) && (await chances()) === 5, "erro de sintaxe nao gasta chance", m);
  m = await rodar("DELETE FROM especies");
  ok(/SELECT .investigar./.test(m) && (await chances()) === 5, "DELETE bloqueado", m);
  m = await rodar("WITH x AS (DELETE FROM especies RETURNING 1) SELECT * FROM x");
  ok(/Erro no SQL/.test(m), "DELETE escondido em CTE bloqueado (so leitura)", m);
  m = await rodar(`INSERT INTO capturados (especie_numero, apelido, local_id) VALUES (${pf.alvo_numero}, 'X', ${localId})`);
  ok(/Primeiro identifique/.test(m) && (await chances()) === 5, "INSERT antes de identificar e recusado", m);

  m = await rodar(ERRADA);
  ok(/Nenhum resultado/.test(m) && (await chances()) === 4 && /restantes: 4/.test(m), "consulta com WHERE errada gasta 1 chance", m);

  m = await rodar(`SELECT numero, nome FROM especies WHERE ${where(pf.pistas)}`);
  ok(/Identificada/.test(m) && m.includes(pf.alvo_nome) && (await chances()) === 4, "3 pistas juntas identificam a criatura", m);
  await page.screenshot({ path: "out/shot-2-identificada.png" });

  m = await rodar(`INSERT INTO capturados (especie_numero, apelido, local_id) VALUES (${pf.alvo_numero + 1}, 'X', ${localId})`);
  ok(/errado/.test(m) && (await chances()) === 3, "especie errada gasta 1 chance", m);
  const outroLocal = (localId % 6) + 1;
  m = await rodar(`INSERT INTO capturados (especie_numero, apelido, local_id) VALUES (${pf.alvo_numero}, 'X', ${outroLocal})`);
  ok(/local_id/.test(m) && (await chances()) === 2, "local errado gasta 1 chance", m);
  m = await rodar("INSERT INTO capturados (especie_numero apelido) VALUES (1, 'a')");
  ok(/Erro no SQL/.test(m) && (await chances()) === 2, "INSERT com erro de sintaxe nao gasta", m);
  m = await rodar(`INSERT INTO capturados (especie_numero, apelido, local_id) VALUES (${pf.alvo_numero}, 'Teste', ${localId})`);
  ok(/capturado/.test(m), "captura correta funciona mesmo com poucas chances", m);
  await page.screenshot({ path: "out/shot-3-capturado.png" });
  ok((await inv()).pokedex === "1/386", "pokedex 1/386", JSON.stringify(await inv()));
  ok((await page.textContent("#capturas")).includes(pf.alvo_nome), "criatura aparece em 'Suas capturas'");
  m = await rodar("SELECT count(*) AS n FROM capturados");
  ok(/1 linha/.test(m), "tabela capturados tem so 1 linha (rollbacks funcionaram)", m);

  /* ---------- FUGA ---------- */
  console.log("\nFuga:");
  await page.click("text=Nova expedição");
  await page.click(".local >> nth=1");
  await page.waitForSelector(".pistas");
  ok((await chances()) === 5, "nova criatura: chances voltam a 5");
  for (let k = 1; k <= 4; k++) { await rodar(ERRADA); }
  ok((await chances()) === 1, "apos 4 erros sobra 1 chance");
  m = await rodar(ERRADA);
  ok(/fugiu/.test(m), "no 5o erro a criatura foge", m);
  ok(await page.isVisible(".locais"), "volta para a escolha de locais");
  ok((await page.evaluate(() => window.__poquery.estado.fase)) === "mapa", "estado do jogo e 'mapa'");
  ok((await inv()).pokedex === "1/386", "fuga nao altera a pokedex");

  /* ---------- DIFICIL ---------- */
  console.log("\nDificil:");
  await page.click("text=Difícil: 3 pistas + isca");
  await page.click(".local >> nth=2");
  await page.waitForSelector(".pistas");
  tela = await pistasNaTela();
  ok(tela.length === 4 && tela[3].bloqueada, "3 pistas + 4a bloqueada");
  const pd = acharPuzzle("dificil", tela.slice(0, 3).map((t) => t.texto));
  ok(!!pd, "pistas existem no gerador");
  const local2 = await page.evaluate(() => window.__poquery.estado.local.id);

  m = await rodar(`SELECT numero, nome FROM especies WHERE ${where(pd.pistas.slice(0, 3))}`);
  ok(/Ainda h/.test(m) && /entre elas/.test(m) && (await chances()) === 5, "3 pistas deixam candidatas (sem custo)", m);
  await page.click("text=/Usar Isca de Pesquisa/");
  await page.waitForFunction(() => !document.querySelector(".pistas li.bloqueada"));
  tela = await pistasNaTela();
  ok(tela[3].texto === pd.pistas[3].texto, "isca revela a 4a pista certa");
  ok((await inv()).isca === 2, "isca gasta (3 -> 2)");
  m = await rodar(`SELECT numero, nome FROM especies WHERE ${where(pd.pistas)}`);
  ok(/Identificada/.test(m), "4 pistas identificam", m);
  await page.screenshot({ path: "out/shot-4-dificil.png" });
  m = await rodar(`INSERT INTO capturados (especie_numero, apelido, local_id) VALUES (${pd.alvo_numero}, 'Dif', ${local2})`);
  ok(/capturado/.test(m), "captura no dificil", m);

  /* ---------- FARO ---------- */
  console.log("\nFaro:");
  await page.click("text=Nova expedição");
  await page.click("text=Recarregar recursos");
  await page.waitForTimeout(400);
  i0 = await inv();
  ok(i0.faro === 3 && i0.isca === 3, "recarregar recursos devolve 3 iscas e 3 faros", JSON.stringify(i0));
  await page.click(".local >> nth=3");
  await page.waitForSelector(".pistas");
  tela = await pistasNaTela();
  const pf2 = acharPuzzle("dificil", tela.slice(0, 3).map((t) => t.texto));
  ok(!!pf2, "pistas existem no gerador");
  if (pf2 && pf2.faro) {
    await page.click("text=/Usar Isca de Faro/");
    await page.waitForSelector(".pistas li.faro");
    tela = await pistasNaTela();
    ok(tela.find((t) => t.faro).texto === pf2.faro.texto, "faro mostra a dica de nome certa");
    ok(!tela.find((t) => t.faro).texto.includes(pf2.alvo_nome), "faro nao revela o nome inteiro");
    m = await rodar(`SELECT numero, nome FROM especies WHERE ${where(pf2.pistas.slice(0, 3))} AND ${pf2.faro.sql}`);
    ok(/Identificada/.test(m), "3 pistas + faro identificam sem a isca comum", m);
  } else {
    ok(false, "puzzle sem faro (inesperado nesta semente)");
  }

  /* ---------- PERSISTENCIA ---------- */
  console.log("\nPersistencia:");
  await page.reload();
  await page.waitForSelector("#jogo:not([hidden])", { timeout: 60000 });
  await page.click('#tela-menu [data-ir="capturar"]');
  const depois = await inv();
  ok(/^2\//.test(depois.pokedex), "apos recarregar a pagina o progresso continua", JSON.stringify(depois));

  ok(erros.length === 0, "sem erros no console do navegador", erros.slice(0, 3).join(" | "));
  console.log(`\n${passou} ok, ${falhas} falhas`);
  await browser.close();
  process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error("ERRO NO TESTE:", e); process.exit(2); });
