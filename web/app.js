// PoQuery - primeira versao jogavel (nivel 1: identificar e capturar).
// O banco (Postgres, via PGlite) roda inteiro no navegador. Nada e enviado a servidor.
import { PGlite } from "./vendor/pglite/index.js";
import { montarLivro } from "./livro.js";
import { renderGuiaMenu, renderGuiaJogo } from "./guia.js";

const VERSAO_BANCO = "5"; // aumente quando o schema ou os dados mudarem: o banco local e refeito
const ARQUIVOS_SQL = ["schema", "base", "gen1", "gen2", "gen3"];
const LIMITE_LINHAS = 200;
const CHANCES = 5; // erros permitidos por criatura antes de ela fugir

let db;
let puzzles = { facil: [], dificil: [] };

const estado = {
  tela: "menu", // menu | capturar | lab | livro
  fase: "mapa", // mapa | encontro | capturado
  dificuldade: "facil",
  locais: [],
  local: null,
  puzzle: null,
  iscaUsada: false,
  faroTexto: null,
  identificada: false,
  chances: CHANCES,
  inv: { isca: 0, faro: 0 },
  pokedex: 0,
  totalEspecies: 0,
  capturados: [],
  esquema: [],
  ultimaCaptura: null,
};

/* ---------- utilidades de DOM ---------- */
const $ = (s) => document.querySelector(s);

function h(tag, props = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, "");
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const f of filhos.flat()) {
    if (f == null || f === false) continue;
    e.append(f.nodeType ? f : document.createTextNode(String(f)));
  }
  return e;
}

function mensagem(texto, tipo = "", detalhe = "") {
  const m = $("#mensagem");
  m.className = "mensagem " + tipo;
  m.replaceChildren(texto);
  if (detalhe) m.append(h("pre", {}, detalhe));
}

/* ---------- banco ---------- */
function apagarBancoLocal() {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.deleteDatabase("/pglite/poquery");
      req.onsuccess = req.onerror = req.onblocked = () => resolve();
    } catch {
      resolve();
    }
  });
}

function lerVersaoSalva() {
  try { return localStorage.getItem("poquery-versao"); } catch { return null; }
}
function salvarVersao() {
  try { localStorage.setItem("poquery-versao", VERSAO_BANCO); } catch { /* sem armazenamento: tudo bem */ }
}

async function iniciarBanco() {
  const texto = $("#carregando-texto");
  if (lerVersaoSalva() !== VERSAO_BANCO) await apagarBancoLocal();

  texto.textContent = "Ligando o motor do banco de dados...";
  try {
    db = new PGlite("idb://poquery");
    await db.waitReady;
  } catch (e) {
    console.warn("IndexedDB indisponivel, usando memoria:", e);
    db = new PGlite();
    await db.waitReady;
  }

  const existe = (await db.query("SELECT to_regclass('public.especies') AS t")).rows[0].t;
  if (!existe) {
    for (const nome of ARQUIVOS_SQL) {
      texto.textContent = `Montando o laboratório (${nome}.sql)...`;
      const sql = await (await fetch(`data/${nome}.sql`)).text();
      await db.exec(nome.startsWith("gen") ? `BEGIN;\n${sql}\nCOMMIT;` : sql);
    }
  }
  salvarVersao();
}

async function lerInventario() {
  const r = await db.query(
    "SELECT i.tipo, v.quantidade FROM inventario v JOIN itens i ON i.id = v.item_id");
  const inv = { isca: 0, faro: 0 };
  for (const x of r.rows) inv[x.tipo] = Number(x.quantidade);
  estado.inv = inv;
}

async function gastar(tipo) {
  const r = await db.query(
    `UPDATE inventario SET quantidade = quantidade - 1
     WHERE item_id = (SELECT id FROM itens WHERE tipo = $1) AND quantidade > 0
     RETURNING quantidade`, [tipo]);
  await lerInventario();
  return r.rows.length > 0;
}

async function atualizarDados() {
  await lerInventario();
  estado.totalEspecies = Number((await db.query("SELECT count(*) AS n FROM especies")).rows[0].n);
  estado.pokedex = Number((await db.query("SELECT count(DISTINCT especie_numero) AS n FROM capturados")).rows[0].n);
  estado.capturados = (await db.query(
    `SELECT c.id, e.nome, c.apelido FROM capturados c
     JOIN especies e ON e.numero = c.especie_numero ORDER BY c.id DESC`)).rows;
  estado.esquema = (await db.query(
    `SELECT table_name, column_name, data_type FROM information_schema.columns
     WHERE table_schema = 'public' ORDER BY table_name, ordinal_position`)).rows;
}

/* ---------- classificacao e erros ---------- */
function semComentarios(sql) {
  return sql.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--.*$/gm, " ").trim();
}
function tipoDeComando(sql) {
  const limpo = semComentarios(sql).toLowerCase();
  if (/^(select|with)\b/.test(limpo)) return "select";
  if (/^insert\s+into\s+capturados\b/.test(limpo)) return "insert";
  if (/^insert\b/.test(limpo)) return "insert-outro";
  return "outro";
}
function dicaDeErro(msg) {
  if (/does not exist/i.test(msg)) return "Confira os nomes de tabelas e colunas no Caderno de campo, ao lado.";
  if (/syntax error/i.test(msg)) return "Há um erro de escrita no SQL (vírgula, aspas ou palavra-chave).";
  if (/multiple commands/i.test(msg)) return "Execute um comando por vez.";
  if (/read-only/i.test(msg)) return "Na investigação só vale ler dados (SELECT).";
  return "";
}

/* ---------- resultado em tabela ---------- */
function mostrarTabela(res) {
  const box = $("#resultado");
  if (!res.fields || res.fields.length === 0) { box.replaceChildren(); return; }
  const colunas = res.fields.map((f) => f.name);
  const linhas = res.rows.slice(0, LIMITE_LINHAS);
  const tabela = h("table", {},
    h("thead", {}, h("tr", {}, colunas.map((c) => h("th", {}, c)))),
    h("tbody", {}, linhas.map((r) => h("tr", {}, colunas.map((c) => {
      const v = r[c];
      return v == null ? h("td", { class: "nulo" }, "NULL") : h("td", {}, String(v));
    })))));
  const rodape = h("div", { class: "rodape" },
    res.rows.length > LIMITE_LINHAS
      ? `Mostrando ${LIMITE_LINHAS} de ${res.rows.length} linhas.`
      : `${res.rows.length} linha(s).`);
  box.replaceChildren(tabela, rodape);
}

/* ---------- logica de jogo ---------- */
async function iniciarEncontro(local) {
  const ids = (await db.query(
    `SELECT e.numero FROM especies e JOIN local_tipos lt ON lt.tipo = e.tipo1
     WHERE lt.local_id = $1`, [local.id])).rows.map((r) => r.numero);
  const capt = new Set((await db.query("SELECT DISTINCT especie_numero FROM capturados"))
    .rows.map((r) => r.especie_numero));
  const doLocal = puzzles[estado.dificuldade].filter((p) => ids.includes(p.n));
  const novos = doLocal.filter((p) => !capt.has(p.n));
  const pool = novos.length ? novos : doLocal;
  if (!pool.length) { mensagem("Nenhuma criatura encontrada neste local.", "aviso"); return; }

  estado.local = local;
  estado.puzzle = pool[Math.floor(Math.random() * pool.length)];
  estado.iscaUsada = false;
  estado.faroTexto = null;
  estado.identificada = false;
  estado.chances = CHANCES;
  estado.fase = "encontro";
  mensagem("Uma criatura apareceu! Use as pistas e o SQL para descobrir quem é.", "ok");
  $("#resultado").replaceChildren();
  render();
}

function fugir() {
  estado.fase = "mapa";
  estado.puzzle = null;
  mensagem("A criatura fugiu. Escolha um novo local.", "aviso");
  render();
}

async function usarIsca() {
  if (estado.iscaUsada || estado.dificuldade !== "dificil") return;
  if (!(await gastar("isca"))) { mensagem("Você não tem Iscas de Pesquisa.", "aviso"); render(); return; }
  estado.iscaUsada = true;
  mensagem("A isca revelou uma 4ª pista!", "ok");
  render();
}

async function usarFaro() {
  if (estado.faroTexto) return;
  if (!estado.puzzle.faro) { mensagem("Nenhum rastro de nome foi encontrado para esta criatura.", "aviso"); return; }
  if (!(await gastar("faro"))) { mensagem("Você não tem Iscas de Faro.", "aviso"); render(); return; }
  estado.faroTexto = estado.puzzle.faro;
  mensagem("Você farejou um rastro do nome!", "ok");
  render();
}

async function registrarErro(texto) {
  estado.chances -= 1;
  if (estado.chances <= 0) {
    estado.fase = "mapa";
    estado.puzzle = null;
    render();
    mensagem(`${texto} Foram ${CHANCES} erros: a criatura fugiu! Escolha um novo local.`, "erro");
    return;
  }
  render(); // atualiza as chances ANTES de avisar, para tela e mensagem concordarem
  mensagem(`${texto} Chances restantes: ${estado.chances}.`, "aviso");
}

async function analisarInvestigacao(res, sql) {
  const alvo = estado.puzzle;
  const campos = res.fields.map((f) => f.name);
  const temNum = campos.includes("numero");
  const temNome = campos.includes("nome");
  const total = res.rows.length;
  // Só conta como erro uma consulta que tenta filtrar (tem WHERE). Explorar sem filtro é livre.
  const filtrando = /\bwhere\b/i.test(semComentarios(sql));
  const falha = (texto) => (filtrando ? registrarErro(texto) : mensagem(texto, "aviso"));

  if (total === 0) {
    return falha("Nenhum resultado: alguma condição está eliminando todas as criaturas.");
  }
  if (!temNum && !temNome) {
    mensagem("Inclua `numero` ou `nome` no SELECT para eu reconhecer as criaturas do resultado.", "aviso");
    return;
  }
  const eAlvo = (r) => (temNum ? Number(r.numero) === alvo.n : r.nome === alvo.nome);
  const contem = res.rows.some(eAlvo);

  if (total === 1 && contem) {
    estado.identificada = true;
    mensagem(`Identificada! Era ${alvo.nome}. Agora registre a captura com um INSERT.`, "ok");
    render();
    return;
  }
  if (total === 1) return falha("Essa criatura não bate com as pistas.");
  if (contem) {
    mensagem(`Ainda há ${total} candidatas, e a criatura procurada está entre elas. Refine a busca.`, "aviso");
    return;
  }
  return falha(`A criatura procurada NÃO está neste resultado (${total} linhas). Revise suas condições.`);
}

async function executarSelect(sql) {
  let res;
  try {
    await db.exec("BEGIN READ ONLY");
    res = await db.query(sql);
  } catch (e) {
    await db.exec("ROLLBACK").catch(() => {});
    mensagem("Erro no SQL (isto não gasta chance).", "erro", `${e.message}\n${dicaDeErro(e.message)}`.trim());
    $("#resultado").replaceChildren();
    return;
  }
  await db.exec("ROLLBACK").catch(() => {});
  mostrarTabela(res);
  if (estado.fase === "encontro" && !estado.identificada) {
    await analisarInvestigacao(res, sql);
  } else {
    mensagem(`${res.rows.length} linha(s) retornada(s).`, "ok");
  }
}

async function executarInsert(sql) {
  if (estado.fase !== "encontro" || !estado.identificada) {
    mensagem("Primeiro identifique a criatura: sua consulta precisa retornar exatamente 1 linha, a certa.", "aviso");
    return;
  }
  const alvo = estado.puzzle;
  const maxAntes = Number((await db.query("SELECT COALESCE(MAX(id), 0) AS m FROM capturados")).rows[0].m);

  let res;
  try {
    await db.exec("BEGIN");
    res = await db.query(sql);
  } catch (e) {
    await db.exec("ROLLBACK").catch(() => {});
    mensagem("Erro no SQL (isto não gasta chance).", "erro", `${e.message}\n${dicaDeErro(e.message)}`.trim());
    return;
  }

  const novas = (await db.query(
    "SELECT id, especie_numero, apelido, local_id FROM capturados WHERE id > $1 ORDER BY id", [maxAntes])).rows;
  let erro = null;
  if (novas.length !== 1) erro = `Você registrou ${novas.length} criaturas; registre exatamente 1 por tentativa.`;
  else if (Number(novas[0].especie_numero) !== alvo.n) erro = `O especie_numero ${novas[0].especie_numero} não é o da criatura identificada.`;
  else if (Number(novas[0].local_id) !== estado.local.id) erro = `O local_id ${novas[0].local_id} está errado: onde ela foi avistada? Consulte a tabela locais.`;

  if (erro) {
    await db.exec("ROLLBACK").catch(() => {});
    await registrarErro(`A query rodou, mas o registro está errado. ${erro}`);
    return;
  }

  await db.exec("COMMIT");
  const ficha = (await db.query("SELECT * FROM especies WHERE numero = $1", [alvo.n])).rows[0];
  estado.ultimaCaptura = { ficha, apelido: novas[0].apelido };
  estado.fase = "capturado";
  await atualizarDados();
  mensagem(`${alvo.nome} capturado!`, "ok");
  mostrarTabela(res);
  render();
}

async function executar() {
  const sql = $("#editor").value.trim();
  if (!sql) return;
  const tipo = tipoDeComando(sql);
  if (tipo === "select") return executarSelect(sql);
  if (tipo === "insert") return executarInsert(sql);
  if (tipo === "insert-outro") {
    mensagem("Para registrar uma captura, use INSERT INTO capturados (...).", "aviso");
    return;
  }
  mensagem("Neste nível você pode usar SELECT (investigar) e INSERT INTO capturados (registrar).", "aviso");
}

async function recarregarRecursos() {
  await db.exec("UPDATE inventario SET quantidade = 3");
  await atualizarDados();
  mensagem("Recursos recarregados (modo de teste).", "ok");
  render();
}

async function resetar() {
  if (!confirm("Apagar todo o progresso e refazer o laboratório?")) return;
  try { await db.close(); } catch { /* ignora */ }
  await apagarBancoLocal();
  try { localStorage.removeItem("poquery-versao"); } catch { /* ignora */ }
  location.reload();
}

/* ---------- navegacao entre telas ---------- */
const TELAS = ["menu", "capturar", "lab", "livro"];

function irPara(tela) {
  if (!TELAS.includes(tela)) return;
  estado.tela = tela;
  for (const t of TELAS) $(`#tela-${t}`).hidden = t !== tela;
  $("#btn-menu").hidden = tela === "menu";
  window.scrollTo({ top: 0 });
  if (tela === "capturar") render();
}

function levarParaTerminal(sql) {
  irPara("capturar");
  const ed = $("#editor");
  ed.value = sql;
  ed.focus();
  ed.scrollIntoView({ block: "center" });
}

/* ---------- renderizacao ---------- */
function renderStatus() {
  $("#status").replaceChildren(
    h("span", { class: "chip" }, "Isca de Pesquisa ", h("b", {}, estado.inv.isca)),
    h("span", { class: "chip" }, "Isca de Faro ", h("b", {}, estado.inv.faro)),
    h("span", { class: "chip" }, "Registro ", h("b", {}, `${estado.pokedex}/${estado.totalEspecies}`)));
}

function renderExpedicao() {
  const box = $("#expedicao");
  if (estado.fase === "mapa") {
    box.replaceChildren(
      h("h2", {}, "Escolha onde explorar"),
      h("p", { class: "ajuda" }, "Cada local atrai tipos diferentes de criaturas. Uma delas vai aparecer."),
      h("div", { class: "alternar", role: "group", "aria-label": "Dificuldade" },
        h("button", { "aria-pressed": String(estado.dificuldade === "facil"),
          onclick: () => { estado.dificuldade = "facil"; render(); } }, "Fácil: 3 pistas"),
        h("button", { "aria-pressed": String(estado.dificuldade === "dificil"),
          onclick: () => { estado.dificuldade = "dificil"; render(); } }, "Difícil: 3 pistas + isca")),
      h("div", { class: "locais" }, estado.locais.map((l) =>
        h("button", { class: "local", onclick: () => iniciarEncontro(l) },
          h("strong", {}, l.nome),
          h("small", {}, l.descricao),
          h("div", { class: "tipos" }, l.tipos.join(" · "))))));
    return;
  }

  if (estado.fase === "capturado") {
    const { ficha, apelido } = estado.ultimaCaptura;
    const seg = ficha.tipo2 ? `${ficha.tipo1} / ${ficha.tipo2}` : ficha.tipo1;
    box.replaceChildren(h("div", { class: "card-captura" },
      h("p", { class: "ajuda" }, "Captura registrada"),
      h("h3", {}, ficha.nome),
      h("p", { class: "ajuda" }, `Apelido: ${apelido ?? "(sem apelido)"} · tipo ${seg}`),
      h("div", { class: "status-grid" },
        [["HP", ficha.hp], ["Ataque", ficha.ataque], ["Defesa", ficha.defesa],
         ["Atq. esp.", ficha.ataque_esp], ["Def. esp.", ficha.defesa_esp], ["Velocidade", ficha.velocidade]]
          .map(([k, v]) => h("div", {}, h("small", {}, k), h("b", {}, v)))),
      h("button", { class: "primario", onclick: () => { estado.fase = "mapa"; mensagem(""); render(); } },
        "Nova expedição")));
    return;
  }

  // encontro
  const p = estado.puzzle;
  const pistasBase = p.pistas.slice(0, 3);
  const quarta = p.pistas[3];
  const itens = pistasBase.map((t, i) => h("li", {}, h("span", { class: "n" }, i + 1), t));
  if (estado.dificuldade === "dificil") {
    itens.push(estado.iscaUsada
      ? h("li", {}, h("span", { class: "n" }, 4), quarta)
      : h("li", { class: "bloqueada" }, h("span", { class: "n" }, 4), "4ª pista oculta. Use uma Isca de Pesquisa."));
  }
  if (estado.faroTexto) itens.push(h("li", { class: "faro" }, h("span", { class: "n" }, "F"), estado.faroTexto));

  box.replaceChildren(
    h("div", { class: "passos" },
      h("span", { class: "passo " + (estado.identificada ? "feito" : "ativo") }, "1. Identificar"),
      h("span", { class: "passo " + (estado.identificada ? "ativo" : "") }, "2. Capturar")),
    h("span", { class: "alvo-banner" }, "Local: ", h("b", {}, estado.local.nome), ` (id ${estado.local.id})`),
    h("div", { class: "chances", "data-chances": estado.chances,
        "aria-label": `Chances restantes: ${estado.chances} de ${CHANCES}` },
      "Chances ",
      Array.from({ length: CHANCES }, (_, k) => h("span", { class: "pip" + (k < estado.chances ? " cheio" : "") }))),
    h("h2", {}, estado.identificada ? "Registre a captura" : "Quem é a criatura?"),
    h("ol", { class: "pistas" }, itens),
    estado.identificada
      ? h("p", { class: "ajuda" },
          "Use INSERT INTO capturados (especie_numero, apelido, local_id) VALUES (...). ",
          "Atenção: um registro errado gasta 1 chance.")
      : h("p", { class: "ajuda" },
          `Descubra a criatura com SELECT. Quando sua consulta retornar exatamente 1 linha, a certa, ela será identificada. Cada consulta com WHERE que não contém a criatura gasta 1 chance: com ${CHANCES} erros, ela foge.`),
    h("div", { class: "acoes" },
      estado.identificada
        ? h("button", { class: "secundario", onclick: () => {
            $("#editor").value = `INSERT INTO capturados (especie_numero, apelido, local_id)\nVALUES (0, 'apelido', 0);`;
            $("#editor").focus();
          } }, "Inserir modelo de INSERT")
        : null,
      estado.dificuldade === "dificil" && !estado.iscaUsada
        ? h("button", { disabled: estado.inv.isca <= 0, onclick: usarIsca }, `Usar Isca de Pesquisa (${estado.inv.isca})`)
        : null,
      !estado.faroTexto
        ? h("button", { disabled: estado.inv.faro <= 0, onclick: usarFaro }, `Usar Isca de Faro (${estado.inv.faro})`)
        : null,
      h("button", { class: "perigo", onclick: fugir }, "Deixar fugir")));
}

function renderLateral() {
  // esquema
  const porTabela = new Map();
  for (const c of estado.esquema) {
    if (!porTabela.has(c.table_name)) porTabela.set(c.table_name, []);
    porTabela.get(c.table_name).push(c);
  }
  $("#esquema").replaceChildren(...[...porTabela].map(([t, cols]) =>
    h("details", {}, h("summary", {}, t),
      h("ul", {}, cols.map((c) => h("li", {}, c.column_name, h("span", {}, c.data_type)))))));

  // capturas
  const cap = $("#capturas");
  cap.replaceChildren(estado.capturados.length
    ? h("ul", { class: "lista-capturas" }, estado.capturados.map((c) =>
        h("li", {}, c.nome, h("span", {}, c.apelido ?? ""))))
    : h("p", { class: "vazio" }, "Nada capturado ainda."));
}

function render() {
  renderStatus();
  renderExpedicao();
  renderLateral();
  renderGuiaJogo($("#guia-jogo"), estado);
}

const EXEMPLOS = [
  "SELECT * FROM locais;",
  "SELECT numero, nome, tipo1 FROM especies LIMIT 10;",
  "SELECT numero, nome FROM especies\nWHERE tipo1 = 'water' AND ataque > 80;",
  "SELECT numero, nome FROM especies\nWHERE nome LIKE 'Pi%';",
  "SELECT numero, nome FROM especies\nORDER BY ataque DESC LIMIT 5;",
  "SELECT * FROM inventario;",
];

function montarColinha() {
  $("#colinha").replaceChildren(...EXEMPLOS.map((ex) =>
    h("button", { class: "exemplo", onclick: () => { $("#editor").value = ex; $("#editor").focus(); } }, ex)));
}

/* ---------- inicio ---------- */
async function main() {
  try {
    puzzles = await (await fetch("data/puzzles.json")).json();
    await iniciarBanco();

    const locais = (await db.query("SELECT id, nome, descricao FROM locais ORDER BY id")).rows;
    const tipos = (await db.query("SELECT local_id, tipo FROM local_tipos ORDER BY local_id, tipo")).rows;
    estado.locais = locais.map((l) => ({
      id: Number(l.id), nome: l.nome, descricao: l.descricao,
      tipos: tipos.filter((t) => t.local_id === l.id).map((t) => t.tipo),
    }));
    await atualizarDados();

    $("#btn-executar").addEventListener("click", executar);
    $("#btn-limpar").addEventListener("click", () => { $("#editor").value = ""; $("#resultado").replaceChildren(); mensagem(""); });
    $("#btn-recarregar").addEventListener("click", recarregarRecursos);
    $("#btn-resetar").addEventListener("click", resetar);
    $("#editor").addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); executar(); }
    });

    montarColinha();
    montarLivro($("#livro-raiz"), { aoLevar: levarParaTerminal });
    document.addEventListener("click", (e) => {
      const alvo = e.target.closest("[data-ir]");
      if (alvo) irPara(alvo.dataset.ir);
    });
    $("#btn-menu").addEventListener("click", () => irPara("menu"));
    $("#btn-titulo").addEventListener("click", () => irPara("menu"));

    $("#carregando").hidden = true;
    $("#jogo").hidden = false;
    irPara("menu");
    renderGuiaMenu($("#guia-menu"));
    render();
    window.__poquery = { estado }; // ajuda a depurar e a testar
  } catch (e) {
    console.error(e);
    $("#carregando-texto").textContent = "Não foi possível iniciar o laboratório.";
    $("#carregando small").textContent = String(e.message ?? e);
  }
}

main();
