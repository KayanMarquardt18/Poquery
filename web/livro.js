// Livro de dicas: o "assistente de SQL" do PoQuery.
// Conteudo estatico (sem servidor e sem IA): explicacoes com analogia, sintaxe, exemplo e erros comuns.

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

export const SECOES = [
  {
    id: "select", titulo: "SELECT e FROM",
    resumo: "Escolhe quais colunas você quer ver e de qual tabela elas vêm.",
    analogia: "Você pede ao arquivista: \"da prateleira ESPECIES, me traga só as fichas com nome e tipo\".",
    sintaxe: "SELECT coluna1, coluna2\nFROM tabela;",
    exemplo: "SELECT numero, nome, tipo1\nFROM especies\nLIMIT 10;",
    dica: "O asterisco (*) significa \"todas as colunas\": SELECT * FROM locais;",
    erro: "Esquecer a vírgula entre colunas, ou escrever FORM em vez de FROM.",
    palavras: "ver mostrar listar colunas tabela asterisco",
  },
  {
    id: "where", titulo: "WHERE",
    resumo: "Filtra as linhas: só ficam as que passam na condição.",
    analogia: "É uma peneira. Cada condição joga fora o que não serve e deixa passar o que serve.",
    sintaxe: "SELECT colunas\nFROM tabela\nWHERE coluna operador valor;",
    exemplo: "SELECT numero, nome\nFROM especies\nWHERE tipo1 = 'water';",
    dica: "Operadores: = (igual), <> (diferente), > (maior), < (menor), >= e <=. Texto vai entre aspas simples; número não leva aspas. \"Acima de\" é >, \"abaixo de\" é <.",
    erro: "Usar aspas duplas no texto ('water' é certo, \"water\" não) ou trocar > por <.",
    palavras: "filtrar condicao igual maior menor acima abaixo peneira",
  },
  {
    id: "and-or", titulo: "AND e OR",
    resumo: "Juntam condições. AND exige todas; OR aceita qualquer uma.",
    analogia: "AND é uma fila de seguranças: você precisa passar por todos. OR é um painel de portas: basta uma abrir.",
    sintaxe: "WHERE condicao1 AND condicao2\nWHERE condicao1 OR condicao2",
    exemplo: "SELECT numero, nome\nFROM especies\nWHERE tipo1 = 'water'\n  AND ataque > 80;",
    dica: "Misturando AND e OR, use parênteses para deixar claro quem agrupa com quem.",
    erro: "Escrever duas condições em seguida sem AND entre elas (dá erro de sintaxe).",
    palavras: "juntar combinar varias condicoes e ou parenteses",
  },
  {
    id: "between", titulo: "BETWEEN",
    resumo: "Pega valores dentro de uma faixa, incluindo as duas pontas.",
    analogia: "É medir com régua: de 60 até 80, contando o 60 e o 80.",
    sintaxe: "WHERE coluna BETWEEN minimo AND maximo",
    exemplo: "SELECT numero, nome\nFROM especies\nWHERE hp BETWEEN 60 AND 80;",
    dica: "É o mesmo que coluna >= 60 AND coluna <= 80. As pistas \"entre X e Y\" viram BETWEEN.",
    erro: "Inverter os valores (BETWEEN 80 AND 60 não encontra nada).",
    palavras: "faixa intervalo entre minimo maximo",
  },
  {
    id: "in", titulo: "IN",
    resumo: "Confere se o valor está numa lista.",
    analogia: "É perguntar ao porteiro: \"o convidado está na lista?\".",
    sintaxe: "WHERE coluna IN (valor1, valor2, valor3)",
    exemplo: "SELECT numero, nome\nFROM especies\nWHERE tipo1 IN ('fire', 'water', 'grass');",
    dica: "É uma forma curta de escrever vários OR na mesma coluna.",
    erro: "Esquecer os parênteses ou as aspas dos textos.",
    palavras: "lista varios valores ou",
  },
  {
    id: "null", titulo: "IS NULL",
    resumo: "Acha campos vazios (sem valor registrado).",
    analogia: "Vazio não é zero nem texto em branco: é uma gaveta sem nada dentro. Por isso não se compara com =.",
    sintaxe: "WHERE coluna IS NULL\nWHERE coluna IS NOT NULL",
    exemplo: "SELECT numero, nome\nFROM especies\nWHERE tipo2 IS NULL;",
    dica: "\"Não há segundo tipo\" vira tipo2 IS NULL. O contrário é IS NOT NULL.",
    erro: "Escrever coluna = NULL: não dá erro, mas nunca encontra nada. É um dos erros mais comuns.",
    palavras: "vazio nulo sem valor segundo tipo",
  },
  {
    id: "like", titulo: "LIKE e LENGTH",
    resumo: "Procura um pedaço de texto, como o começo, o fim ou o meio de um nome.",
    analogia: "É o jogo da forca: você não sabe a palavra toda, mas sabe como ela começa ou termina.",
    sintaxe: "WHERE coluna LIKE 'Pi%'      -- começa com Pi\nWHERE coluna LIKE '%chu'     -- termina com chu\nWHERE coluna LIKE '%ik%'     -- contém ik\nWHERE LENGTH(coluna) = 7     -- tem 7 caracteres",
    exemplo: "SELECT numero, nome\nFROM especies\nWHERE nome LIKE 'Pi%';",
    dica: "O % vale por \"qualquer quantidade de letras\". No Postgres, maiúsculas e minúsculas importam: 'pi%' não acha 'Pikachu'. Para ignorar isso, use ILIKE. As dicas da Isca de Faro viram exatamente esses comandos.",
    erro: "Esquecer o % (LIKE 'Pi' só acha o nome exatamente igual a Pi) ou errar a maiúscula.",
    palavras: "texto nome comeca termina contem parte faro dica forca",
  },
  {
    id: "order", titulo: "ORDER BY",
    resumo: "Coloca o resultado em ordem.",
    analogia: "É arrumar a fila por altura: do menor para o maior (ASC) ou do maior para o menor (DESC).",
    sintaxe: "ORDER BY coluna ASC\nORDER BY coluna DESC",
    exemplo: "SELECT nome, ataque\nFROM especies\nORDER BY ataque DESC;",
    dica: "Sem ASC ou DESC, vale ASC. O ORDER BY vem depois do WHERE, no fim da consulta.",
    erro: "Colocar o ORDER BY antes do WHERE.",
    palavras: "ordenar ranking maior menor crescente decrescente mais forte",
  },
  {
    id: "limit", titulo: "LIMIT",
    resumo: "Limita quantas linhas voltam.",
    analogia: "É dizer ao arquivista: \"só os 5 primeiros, por favor\".",
    sintaxe: "LIMIT quantidade",
    exemplo: "SELECT nome, ataque\nFROM especies\nORDER BY ataque DESC\nLIMIT 3;",
    dica: "Com ORDER BY, vira um \"top N\": as 3 espécies com maior ataque.",
    erro: "Usar LIMIT sem ORDER BY e esperar sempre as mesmas linhas: sem ordem, o banco não garante qual vem primeiro.",
    palavras: "quantidade primeiros top maximo",
  },
  {
    id: "insert", titulo: "INSERT INTO",
    resumo: "Registra uma linha nova numa tabela. É assim que você captura.",
    analogia: "É preencher uma ficha nova no caderno: cada campo da ficha recebe um valor, na mesma ordem.",
    sintaxe: "INSERT INTO tabela (coluna1, coluna2, coluna3)\nVALUES (valor1, valor2, valor3);",
    exemplo: "INSERT INTO capturados (especie_numero, apelido, local_id)\nVALUES (25, 'Zap', 5);",
    dica: "O primeiro valor vai para a primeira coluna, o segundo para a segunda, e assim por diante. Texto entre aspas simples, número sem aspas.",
    erro: "Escrever VALUE em vez de VALUES, ou colocar os valores numa ordem diferente das colunas.",
    palavras: "registrar capturar inserir adicionar nova linha capturados values",
  },
  {
    id: "group", titulo: "COUNT e GROUP BY (próximos níveis)",
    resumo: "Conta e resume: quantas criaturas existem em cada grupo.",
    analogia: "É separar as fichas em pilhas (por tipo, por exemplo) e contar quantas há em cada pilha.",
    sintaxe: "SELECT coluna, COUNT(*)\nFROM tabela\nGROUP BY coluna;",
    exemplo: "SELECT tipo1, COUNT(*) AS total\nFROM especies\nGROUP BY tipo1\nORDER BY total DESC;",
    dica: "Também existem AVG (média), SUM (soma), MIN e MAX. Eles vão aparecer nas missões do laboratório.",
    erro: "Pedir uma coluna no SELECT que não está no GROUP BY nem dentro de uma função como COUNT.",
    palavras: "contar agrupar media soma estatistica analise",
  },
  {
    id: "erros", titulo: "Como ler mensagens de erro",
    resumo: "O banco responde em inglês, mas a pista está sempre no mesmo lugar.",
    analogia: "É como um corretor apontando com o dedo: o erro costuma estar logo antes da palavra que ele mostra.",
    sintaxe: "syntax error at or near \"X\"      -> olhe logo ANTES de X\ncolumn \"x\" does not exist       -> nome de coluna errado\nrelation \"x\" does not exist     -> nome de tabela errado",
    exemplo: "SELECT numero nome FROM especies;",
    dica: "O exemplo acima tem erro de propósito (falta a vírgula). Rode no terminal e leia a mensagem. Os nomes certos de tabelas e colunas estão no Caderno de campo.",
    erro: "Mexer em várias coisas de uma vez. Corrija uma, rode de novo.",
    palavras: "erro mensagem ingles ajuda socorro syntax",
  },
];

export const OBJETIVOS = [
  ["Ver dados de uma tabela", "select"],
  ["Filtrar por uma condição", "where"],
  ["Combinar várias condições", "and-or"],
  ["Achar valores numa faixa", "between"],
  ["Achar campos vazios", "null"],
  ["Procurar pedaço de um nome", "like"],
  ["Ordenar ou fazer ranking", "order"],
  ["Pegar só alguns resultados", "limit"],
  ["Registrar uma captura", "insert"],
  ["Contar ou resumir", "group"],
  ["Entender um erro", "erros"],
];

export function montarLivro(raiz, { aoLevar }) {
  const itens = new Map();

  const lista = SECOES.map((s) => {
    const el = h("details", { class: "secao-livro", id: `livro-${s.id}` },
      h("summary", {}, s.titulo),
      h("p", { class: "resumo" }, s.resumo),
      h("p", {}, h("b", {}, "Analogia: "), s.analogia),
      h("p", { class: "rotulo" }, "Sintaxe"),
      h("pre", { class: "codigo" }, s.sintaxe),
      h("p", { class: "rotulo" }, "Exemplo"),
      h("pre", { class: "codigo" }, s.exemplo),
      h("div", { class: "acoes" },
        h("button", { class: "secundario", onclick: () => aoLevar(s.exemplo) }, "Levar o exemplo para o terminal")),
      s.dica ? h("p", {}, h("b", {}, "Dica: "), s.dica) : null,
      s.erro ? h("p", { class: "erro-comum" }, h("b", {}, "Erro comum: "), s.erro) : null);
    el.dataset.busca = `${s.titulo} ${s.resumo} ${s.palavras}`.toLowerCase();
    itens.set(s.id, el);
    return el;
  });

  const contagem = h("p", { class: "ajuda", "aria-live": "polite" });
  const busca = h("input", {
    type: "search", id: "livro-busca", placeholder: "Buscar: filtrar, ordenar, vazio, texto...",
    autocomplete: "off",
  });

  function filtrar() {
    const q = busca.value.trim().toLowerCase();
    let visiveis = 0;
    for (const el of lista) {
      const mostra = !q || el.dataset.busca.includes(q);
      el.hidden = !mostra;
      if (mostra) visiveis++;
    }
    contagem.textContent = q ? `${visiveis} tópico(s) encontrado(s).` : "";
  }
  busca.addEventListener("input", filtrar);

  function abrir(id) {
    busca.value = "";
    filtrar();
    const el = itens.get(id);
    if (!el) return;
    for (const outro of lista) if (outro !== el) outro.open = false;
    el.open = true;
    el.scrollIntoView({ behavior: "smooth", block: "start" });
    el.classList.add("destaque");
    setTimeout(() => el.classList.remove("destaque"), 1600);
  }

  raiz.replaceChildren(
    h("div", { class: "painel" },
      h("h2", {}, "Assistente: qual comando eu uso?"),
      h("p", { class: "ajuda" }, "Escolha o que você quer fazer, e eu abro a explicação certa."),
      h("div", { class: "objetivos" }, OBJETIVOS.map(([rotulo, id]) =>
        h("button", { class: "objetivo", "data-secao": id, onclick: () => abrir(id) }, rotulo)))),
    h("div", { class: "painel" },
      h("h2", {}, "Todos os tópicos"),
      h("label", { class: "ajuda", for: "livro-busca" }, "Busque por palavra:"),
      busca, contagem,
      h("div", { class: "lista-livro" }, lista)));

  return { abrir };
}
