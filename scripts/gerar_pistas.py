"""Gerador de pistas do PoQuery.

Cada encontro tem um pokemon alvo e pistas verdadeiras sobre ele.
  facil:   3 pistas isolam exatamente 1 especie.
  dificil: 3 pistas deixam de 2 a 4 candidatas; a 4a pista (isca) isola 1.

Regras de qualidade (testadas em tests/test_pistas.py):
  - o alvo SEMPRE satisfaz todas as pistas;
  - nenhuma pista repete a coluna de outra;
  - cada pista elimina pelo menos 15% das candidatas que restavam;
  - nenhuma pista e "trivial" (satisfeita por mais de 65% de todas as especies);
  - mesma semente = mesmo puzzle (reprodutivel).

Uso:
  python gerar_pistas.py data/pokemon.csv 3                     (resumo)
  python gerar_pistas.py data/pokemon.csv 3 --export saida.json (exporta puzzles)
"""
import json
import random
import sys
from dataclasses import dataclass

import numpy as np
import pandas as pd

ROMANOS = {"I": 1, "II": 2, "III": 3, "IV": 4, "V": 5, "VI": 6, "VII": 7, "VIII": 8, "IX": 9}

TIPOS_PT = {
    "normal": "normal", "fire": "fogo", "water": "água", "electric": "elétrico", "grass": "planta",
    "ice": "gelo", "fighting": "lutador", "poison": "veneno", "ground": "terra", "flying": "voador",
    "psychic": "psíquico", "bug": "inseto", "rock": "pedra", "ghost": "fantasma", "dragon": "dragão",
    "dark": "sombrio", "steel": "aço", "fairy": "fada",
}

# coluna -> (rotulo no relatorio, e decimal?)
NUMERICAS = {
    "hp": ("HP", False), "ataque": ("ataque", False), "defesa": ("defesa", False),
    "ataque_esp": ("ataque especial", False), "defesa_esp": ("defesa especial", False),
    "velocidade": ("velocidade", False), "taxa_captura": ("taxa de captura", False),
    "altura_m": ("altura em metros", True), "peso_kg": ("peso em kg", True),
}

REDUCAO_MINIMA = 0.15      # cada pista deve eliminar >= 15% das candidatas restantes
SELETIVIDADE_MAXIMA = 0.65  # uma pista nao pode valer para mais de 65% de todas as especies


@dataclass
class Pista:
    texto: str
    sql: str
    coluna: str
    mask: np.ndarray


def carregar(csv, max_gen=3):
    d = pd.read_csv(csv, encoding="utf-16", sep="\t")
    d["geracao"] = d["gen"].map(ROMANOS)
    d = d[d["geracao"] <= max_gen].rename(columns={
        "national_number": "numero", "english_name": "nome", "primary_type": "tipo1",
        "secondary_type": "tipo2", "attack": "ataque", "defense": "defesa",
        "sp_attack": "ataque_esp", "sp_defense": "defesa_esp", "speed": "velocidade",
        "capture_rate": "taxa_captura", "height_m": "altura_m", "weight_kg": "peso_kg",
        "is_legendary": "lendario"})
    d["taxa_captura"] = pd.to_numeric(d["taxa_captura"], errors="coerce")
    return d.sort_values("numero").reset_index(drop=True)


def _fmt(x):
    return f"{x:g}"


def pistas_possiveis(d, idx, rng):
    """Todas as pistas verdadeiras sobre a especie d.iloc[idx] que passam nas regras de qualidade."""
    t = d.iloc[idx]
    n = len(d)
    brutas = []

    brutas.append(Pista(
        f"Seu tipo principal é {TIPOS_PT[t.tipo1]} ('{t.tipo1}').",
        f"tipo1 = '{t.tipo1}'", "tipo1", (d.tipo1 == t.tipo1).to_numpy()))

    if pd.isna(t.tipo2):
        brutas.append(Pista("Não há registro de um segundo tipo.",
                            "tipo2 IS NULL", "tipo2", d.tipo2.isna().to_numpy()))
    else:
        brutas.append(Pista(
            f"Há um segundo tipo registrado: {TIPOS_PT[t.tipo2]} ('{t.tipo2}').",
            f"tipo2 = '{t.tipo2}'", "tipo2", (d.tipo2 == t.tipo2).to_numpy()))

    brutas.append(Pista(f"Foi catalogado na geração {t.geracao}.",
                        f"geracao = {t.geracao}", "geracao", (d.geracao == t.geracao).to_numpy()))

    brutas.append(Pista(
        "Tem status de lendário." if t.lendario else "Não é uma criatura lendária.",
        f"lendario = {int(t.lendario)}", "lendario", (d.lendario == t.lendario).to_numpy()))

    for col, (rot, decimal) in NUMERICAS.items():
        v = t[col]
        if pd.isna(v):
            continue
        folga = rng.choice([0.05, 0.15, 0.3])
        if decimal:
            passo = max(0.1, v * folga)
            lo, hi = round(v - passo, 1), round(v + passo, 1)
        else:
            passo = max(1, round(v * folga))
            lo, hi = int(v - passo), int(v + passo)
        lado = rng.choice(["acima", "abaixo", "entre"])
        serie = d[col]
        if lado == "acima":
            brutas.append(Pista(f"Medição de campo: {rot} acima de {_fmt(lo)}.",
                                f"{col} > {_fmt(lo)}", col, (serie > lo).to_numpy()))
        elif lado == "abaixo":
            brutas.append(Pista(f"Medição de campo: {rot} abaixo de {_fmt(hi)}.",
                                f"{col} < {_fmt(hi)}", col, (serie < hi).to_numpy()))
        else:
            brutas.append(Pista(f"Medição de campo: {rot} entre {_fmt(lo)} e {_fmt(hi)}.",
                                f"{col} BETWEEN {_fmt(lo)} AND {_fmt(hi)}", col,
                                serie.between(lo, hi).to_numpy()))

    # filtros de qualidade e garantia de verdade
    boas = []
    for p in brutas:
        assert p.mask[idx], f"pista falsa para o alvo: {p.sql}"
        if p.mask.sum() / n <= SELETIVIDADE_MAXIMA:
            boas.append(p)
    return boas


def dicas_de_nome(d, idx):
    """Dicas PARCIAIS do nome (nunca o nome inteiro). Usam LIKE e LENGTH, que o jogador precisa aprender."""
    nome = d.nome.iloc[idx]
    n = len(nome)
    out = []
    for k in (1, 2, 3):
        sub = nome[:k]
        if k < n and sub.isalpha():
            out.append(Pista(f"Farejando... o nome começa com '{sub}'.", f"nome LIKE '{sub}%'",
                             "nome", d.nome.str.startswith(sub).to_numpy()))
    for k in (2, 3):
        sub = nome[-k:]
        if k < n and sub.isalpha():
            out.append(Pista(f"Farejando... o nome termina com '{sub}'.", f"nome LIKE '%{sub}'",
                             "nome", d.nome.str.endswith(sub).to_numpy()))
    for k in (2, 3):
        for i in range(1, n - k):  # miolo do nome, sem o comeco nem o fim
            sub = nome[i:i + k]
            if sub.isalpha() and sub.islower():
                out.append(Pista(f"Farejando... o nome contém '{sub}'.", f"nome LIKE '%{sub}%'",
                                 "nome", d.nome.str.contains(sub, regex=False).to_numpy()))
    out.append(Pista(f"Farejando... o nome tem {n} caracteres.", f"LENGTH(nome) = {n}",
                     "nome", (d.nome.str.len() == n).to_numpy()))
    return out


def gerar_faro(d, idx, mascara_das_pistas, rng):
    """Escolhe uma dica de nome que, somada as pistas normais, isola o alvo. None se nao existir."""
    boas = [p for p in dicas_de_nome(d, idx) if int((mascara_das_pistas & p.mask).sum()) == 1]
    if not boas:
        return None
    p = rng.choice(boas)
    assert p.mask[idx]
    return {"texto": p.texto, "sql": p.sql, "coluna": p.coluna}


def gerar(d, idx, dificuldade, semente=42, tentativas=1500):
    """Retorna um dict de puzzle, ou None se nao achou combinacao valida."""
    rng = random.Random(f"{semente}-{idx}-{dificuldade}")
    pool = pistas_possiveis(d, idx, rng)
    n_pistas = 3 if dificuldade == "facil" else 4
    if len(pool) < n_pistas:
        return None
    n = len(d)
    for _ in range(tentativas):
        esc = rng.sample(pool, n_pistas)
        if len({p.coluna for p in esc}) < n_pistas:
            continue
        mask, contagens, ok = None, [], True
        anterior = n
        for p in esc:
            mask = p.mask if mask is None else (mask & p.mask)
            c = int(mask.sum())
            contagens.append(c)
            if c > anterior * (1 - REDUCAO_MINIMA):
                ok = False
                break
            anterior = c
        if not ok:
            continue
        if dificuldade == "facil" and contagens[2] == 1:
            valido = True
        elif dificuldade == "dificil" and 2 <= contagens[2] <= 4 and contagens[3] == 1:
            valido = True
        else:
            valido = False
        if valido:
            # mascara das 3 primeiras pistas (a 4a, do dificil, e da isca comum)
            m3 = esc[0].mask & esc[1].mask & esc[2].mask
            return {
                "faro": gerar_faro(d, idx, m3, rng),
                "alvo_numero": int(d.numero.iloc[idx]),
                "alvo_nome": d.nome.iloc[idx],
                "dificuldade": dificuldade,
                "pistas": [{"texto": p.texto, "sql": p.sql, "coluna": p.coluna} for p in esc],
                "contagens": contagens,
            }
    return None


def gerar_todos(d, semente=42):
    resultado = {"facil": [], "dificil": [], "sem_puzzle": {"facil": [], "dificil": []}}
    for dif in ("facil", "dificil"):
        for i in range(len(d)):
            p = gerar(d, i, dif, semente)
            if p:
                resultado[dif].append(p)
            else:
                resultado["sem_puzzle"][dif].append(d.nome.iloc[i])
    return resultado


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    d = carregar(args[0], int(args[1]) if len(args) > 1 else 3)
    res = gerar_todos(d)
    for dif in ("facil", "dificil"):
        print(f"[{dif}] {len(res[dif])}/{len(d)} especies com puzzle valido; "
              f"sem puzzle: {len(res['sem_puzzle'][dif])}")
    if "--export" in sys.argv:
        destino = sys.argv[sys.argv.index("--export") + 1]
        with open(destino, "w", encoding="utf-8") as f:
            json.dump(res, f, ensure_ascii=False, indent=1)
        print("exportado em", destino)
    else:
        for dif, nome in (("facil", "Pikachu"), ("dificil", "Pikachu"), ("dificil", "Mewtwo")):
            p = next((x for x in res[dif] if x["alvo_nome"] == nome), None)
            print(f"\n{dif.upper()} -> alvo: {nome}")
            if p:
                for k, pi in enumerate(p["pistas"], 1):
                    print(f"  pista {k}: {pi['texto']}   [{pi['sql']}]")
