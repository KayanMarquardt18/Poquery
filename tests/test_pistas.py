"""Testes do gerador de pistas. Rodar na raiz do projeto:  python -m pytest tests -v"""
import sqlite3
import sys
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / "scripts"))
import gerar_pistas as gp  # noqa: E402

CSV = RAIZ / "data" / "pokemon.csv"
COBERTURA_MINIMA = {"facil": 0.90, "dificil": 0.95}


@pytest.fixture(scope="session")
def d():
    return gp.carregar(CSV, 3)


@pytest.fixture(scope="session")
def todos(d):
    return gp.gerar_todos(d, semente=42)


@pytest.fixture(scope="session")
def banco(d):
    """Banco SQLite em memoria com a tabela `especies` (mesmos nomes de coluna do jogo)."""
    con = sqlite3.connect(":memory:")
    con.execute("PRAGMA case_sensitive_like = ON")  # igual ao Postgres (LIKE diferencia maiusculas)
    cols = ["numero", "nome", "geracao", "tipo1", "tipo2", "hp", "ataque", "defesa", "ataque_esp",
            "defesa_esp", "velocidade", "taxa_captura", "altura_m", "peso_kg", "lendario"]
    d[cols].to_sql("especies", con, index=False)
    return con


def todos_os_puzzles(todos):
    return todos["facil"] + todos["dificil"]


def numeros(banco, where):
    return {r[0] for r in banco.execute(f"SELECT numero FROM especies WHERE {where}")}


# ---------- regras do gerador ----------

def test_facil_tres_pistas_isolam_exatamente_uma(todos):
    for p in todos["facil"]:
        assert len(p["pistas"]) == 3
        assert p["contagens"][2] == 1, p["alvo_nome"]


def test_dificil_tres_pistas_deixam_2_a_4_e_a_quarta_isola(todos):
    for p in todos["dificil"]:
        assert len(p["pistas"]) == 4
        assert 2 <= p["contagens"][2] <= 4, p["alvo_nome"]
        assert p["contagens"][3] == 1, p["alvo_nome"]


def test_nenhuma_pista_repete_coluna(todos):
    for p in todos_os_puzzles(todos):
        colunas = [x["coluna"] for x in p["pistas"]]
        assert len(colunas) == len(set(colunas)), (p["alvo_nome"], colunas)


def test_cada_pista_elimina_ao_menos_15_por_cento(d, todos):
    for p in todos_os_puzzles(todos):
        anterior = len(d)
        for c in p["contagens"]:
            assert c <= anterior * (1 - gp.REDUCAO_MINIMA) + 1e-9, (p["alvo_nome"], p["contagens"])
            anterior = c


def test_nome_do_alvo_nunca_aparece_no_texto(todos):
    for p in todos_os_puzzles(todos):
        for x in p["pistas"]:
            assert p["alvo_nome"].lower() not in x["texto"].lower(), p["alvo_nome"]


def test_mesma_semente_mesmo_puzzle(d):
    for i in (0, 24, 149, 300):
        a = gp.gerar(d, i, "facil", semente=7)
        b = gp.gerar(d, i, "facil", semente=7)
        assert a == b


def test_sementes_diferentes_variam_o_puzzle(d):
    i = 24  # Pikachu
    puzzles = [gp.gerar(d, i, "facil", semente=s) for s in range(20)]
    validos = [p for p in puzzles if p is not None]
    assert len(validos) >= 10, "poucas sementes acham puzzle para o Pikachu"
    textos = {tuple(x["texto"] for x in p["pistas"]) for p in validos}
    assert len(textos) > 1


@pytest.mark.parametrize("dif", ["facil", "dificil"])
def test_cobertura_minima(d, todos, dif):
    cobertura = len(todos[dif]) / len(d)
    assert cobertura >= COBERTURA_MINIMA[dif], f"{dif}: so {cobertura:.1%} das especies tem puzzle"


# ---------- o SQL de cada pista diz a verdade ----------

def test_alvo_satisfaz_cada_pista_no_sql(banco, todos):
    """Executa o SQL de cada pista de verdade e confere que o alvo esta no resultado."""
    for p in todos_os_puzzles(todos):
        for x in p["pistas"]:
            assert p["alvo_numero"] in numeros(banco, x["sql"]), (p["alvo_nome"], x["sql"])


def test_sql_acumulado_bate_com_as_contagens_do_gerador(banco, todos):
    """A query que o JOGADOR escreveria (pistas com AND) deve dar o mesmo resultado que o gerador previu."""
    for p in todos_os_puzzles(todos):
        for k in range(len(p["pistas"])):
            where = " AND ".join(x["sql"] for x in p["pistas"][: k + 1])
            achados = numeros(banco, where)
            assert len(achados) == p["contagens"][k], (p["alvo_nome"], where)
            assert p["alvo_numero"] in achados


def test_resposta_final_e_exatamente_o_alvo(banco, todos):
    for p in todos_os_puzzles(todos):
        where = " AND ".join(x["sql"] for x in p["pistas"])
        assert numeros(banco, where) == {p["alvo_numero"]}, p["alvo_nome"]


# ---------- Isca de Faro (dica parcial do nome) ----------

def test_faro_existe_quase_sempre(todos):
    for dif, minimo in (("facil", 1.0), ("dificil", 0.99)):
        com = sum(1 for p in todos[dif] if p["faro"])
        assert com / len(todos[dif]) >= minimo, f"{dif}: faro em so {com}/{len(todos[dif])}"


def test_faro_e_verdadeiro_para_o_alvo(banco, todos):
    for p in todos_os_puzzles(todos):
        if p["faro"]:
            assert p["alvo_numero"] in numeros(banco, p["faro"]["sql"]), (p["alvo_nome"], p["faro"]["sql"])


def test_faro_nunca_revela_o_nome_inteiro(todos):
    for p in todos_os_puzzles(todos):
        if p["faro"]:
            assert p["alvo_nome"].lower() not in p["faro"]["texto"].lower(), p["alvo_nome"]


def test_faro_mais_tres_primeiras_pistas_isola_o_alvo(banco, todos):
    """No dificil, o jogador que NAO usa a isca comum ainda resolve com o Faro."""
    for p in todos_os_puzzles(todos):
        if p["faro"]:
            where = " AND ".join(x["sql"] for x in p["pistas"][:3]) + " AND " + p["faro"]["sql"]
            assert numeros(banco, where) == {p["alvo_numero"]}, (p["alvo_nome"], where)
