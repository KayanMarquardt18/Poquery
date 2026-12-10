/* Guia do jogo: o personagem "Kayan" conversa em balões de fala.
   - Menu: introdução em passos (aparece sozinha na 1a visita).
   - Capturar: botão "Pedir dica" com dicas que escalam, sem entregar a resposta. */

const LS_INTRO = "poquery-intro-visto";

const INTRO = [
  "E aí, pesquisador! Eu sou o Kayan e vou ser seu guia aqui no laboratório.",
  "Nosso trabalho é capturar criaturas, mas sem sorte: aqui quem captura é o SQL!",
  "Uma criatura aparece e eu passo 3 pistas. Você transforma cada pista num filtro (WHERE) e descobre quem é.",
  "Achou? Registre a captura com um INSERT. Você tem 5 chances por criatura: errou 5 vezes, ela foge!",
  "Travou? Me chama no botão \"Pedir dica\" ou abre o Livro de dicas. Bora começar?",
];

function h(tag, props = {}, ...filhos) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v);
  }
  for (const f of filhos.flat()) if (f != null) el.append(f);
  return el;
}

function fala(texto, ...botoes) {
  return h("div", { class: "guia" },
    h("img", { class: "guia-foto", src: "img/guia.png", alt: "Kayan, seu guia", width: "119", height: "160" }),
    h("div", { class: "balao", role: "status", "aria-live": "polite" },
      h("b", { class: "guia-nome" }, "Kayan"),
      h("p", {}, texto),
      botoes.length ? h("div", { class: "acoes" }, botoes) : null));
}

/* ---------- menu ---------- */
let passo = 0;
let emIntro = null;

function jaViu() { try { return localStorage.getItem(LS_INTRO) === "1"; } catch { return false; } }
function marcarVisto() { try { localStorage.setItem(LS_INTRO, "1"); } catch { /* sem storage */ } }

export function renderGuiaMenu(raiz) {
  if (emIntro === null) emIntro = !jaViu();
  raiz.replaceChildren();
  if (emIntro) {
    const ultimo = passo >= INTRO.length - 1;
    raiz.append(fala(INTRO[passo],
      h("button", { class: "primario", id: "guia-proximo", onclick: () => {
        if (ultimo) { emIntro = false; marcarVisto(); } else passo += 1;
        renderGuiaMenu(raiz);
      } }, ultimo ? "Bora!" : "Próximo"),
      ultimo ? null : h("button", { class: "secundario", id: "guia-pular", onclick: () => {
        emIntro = false; marcarVisto(); renderGuiaMenu(raiz);
      } }, "Pular")));
  } else {
    raiz.append(fala("De volta, pesquisador! Escolha um módulo. Se quiser, eu explico tudo de novo.",
      h("button", { class: "secundario", id: "guia-reouvir", onclick: () => {
        passo = 0; emIntro = true; renderGuiaMenu(raiz);
      } }, "Ouvir a introdução")));
  }
}

/* ---------- durante o jogo ---------- */
let chave = "";
let nivel = 0;
let aberto = false;

function dicasPara(e) {
  if (e.fase === "mapa") return [
    "Escolha um local no mapa. Cada lugar tem criaturas de tipos diferentes.",
    "Quando a criatura aparecer, eu mostro as pistas. Seu trabalho é virar cada pista em uma condição no WHERE.",
  ];
  if (e.fase === "capturado") return [
    "Boa, capturou! Quer ver sua coleção? Tente: SELECT * FROM capturados;",
    "Depois escolha outro local para uma nova expedição.",
  ];
  if (e.identificada) return [
    "Você já sabe quem é! Agora registre com INSERT INTO capturados (colunas) VALUES (valores);",
    "As colunas são especie_numero, apelido e local_id. O local_id você vê com SELECT * FROM locais;",
    "Lembre: apelido entre aspas simples, e é VALUES (com S). Exemplo de formato: VALUES (25, 'Fulano', 1);",
  ];
  const dicas = [
    "Leia as pistas e traduza cada uma num filtro. Depois junte todos com AND.",
    "Molde: SELECT numero, nome FROM especies WHERE (pista 1) AND (pista 2) AND (pista 3);",
    "A resposta precisa ter exatamente 1 linha, com numero e nome. Sobrou mais de uma? Falta filtro. Veio vazia? Algum filtro está errado: confira os sinais > e <.",
  ];
  if (e.dificuldade === "dificil") dicas.push("No modo difícil, 3 pistas deixam de 2 a 4 candidatas. Use a Isca de Pesquisa para liberar a 4ª pista.");
  return dicas;
}

export function renderGuiaJogo(raiz, e) {
  const nova = `${e.fase}|${e.identificada}|${e.puzzle ? e.puzzle.n : ""}`;
  if (nova !== chave) { chave = nova; nivel = 0; aberto = false; }
  raiz.replaceChildren();
  const dicas = dicasPara(e);
  const aviso = e.fase === "encontro" && !e.identificada && e.chances <= 2
    ? `Cuidado: só restam ${e.chances} chance${e.chances === 1 ? "" : "s"}! Pense bem antes de executar. `
    : "";
  const pedir = h("button", { class: "secundario", id: "guia-dica", onclick: () => {
    if (aberto) nivel = Math.min(nivel + 1, dicas.length - 1); else aberto = true;
    renderGuiaJogo(raiz, e);
  } }, aberto ? (nivel >= dicas.length - 1 ? "Última dica" : "Mais uma dica") : "Pedir dica");
  if (aberto && nivel >= dicas.length - 1) pedir.disabled = true;
  raiz.append(fala(aberto ? aviso + dicas[Math.min(nivel, dicas.length - 1)]
                           : (aviso || "Precisando de uma força? É só me chamar."), pedir));
}
