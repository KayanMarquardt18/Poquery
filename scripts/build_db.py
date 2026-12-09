"""Converte pokemon.csv em schema.sql + um seed por geracao (gen1.sql, gen2.sql, ...)."""
import sys
import pandas as pd

CSV = sys.argv[1]
OUT = sys.argv[2]
MAX_GEN = int(sys.argv[3]) if len(sys.argv) > 3 else 3

ROMANOS = {"I": 1, "II": 2, "III": 3, "IV": 4, "V": 5, "VI": 6, "VII": 7, "VIII": 8, "IX": 9}
TIPOS = ["normal", "fire", "water", "electric", "grass", "ice", "fighting", "poison", "ground",
         "flying", "psychic", "bug", "rock", "ghost", "dragon", "dark", "steel", "fairy"]

# Locais do jogo: cada local atrai alguns tipos
LOCAIS = [
    (1, "Floresta Verdejante", "Mata fechada, cheia de insetos e plantas.", ["grass", "bug"]),
    (2, "Costa Azul", "Praias, recifes e mar aberto.", ["water"]),
    (3, "Caverna Profunda", "Túneis escuros com rochas e minérios.", ["rock", "ground", "steel"]),
    (4, "Pico Gelado", "Montanhas altas, neve e vento forte.", ["ice", "flying", "fighting"]),
    (5, "Cidade Elétrica", "Usinas, fios e movimento constante.", ["electric", "normal", "poison"]),
    (6, "Ruínas Místicas", "Templos antigos e energia estranha.", ["psychic", "ghost", "fairy", "dragon", "dark", "fire"]),
]

def q(v):
    if pd.isna(v):
        return "NULL"
    if isinstance(v, str):
        return "'" + v.replace("'", "''") + "'"
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return str(v)

df = pd.read_csv(CSV, encoding="utf-16", sep="\t")
df["geracao"] = df["gen"].map(ROMANOS)
df = df[df["geracao"] <= MAX_GEN].sort_values("national_number")
df["capture_rate"] = pd.to_numeric(df["capture_rate"], errors="coerce")

schema = """-- PoQuery: schema do banco (dialeto Postgres, roda no PGlite)
CREATE TABLE tipos (
    nome TEXT PRIMARY KEY
);

CREATE TABLE especies (
    numero        INTEGER PRIMARY KEY,
    nome          TEXT NOT NULL,
    geracao       INTEGER NOT NULL,
    tipo1         TEXT NOT NULL REFERENCES tipos(nome),
    tipo2         TEXT REFERENCES tipos(nome),
    hp            INTEGER NOT NULL,
    ataque        INTEGER NOT NULL,
    defesa        INTEGER NOT NULL,
    ataque_esp    INTEGER NOT NULL,
    defesa_esp    INTEGER NOT NULL,
    velocidade    INTEGER NOT NULL,
    taxa_captura  INTEGER,
    altura_m      NUMERIC(6,2),
    peso_kg       NUMERIC(7,2),
    lendario      INTEGER NOT NULL DEFAULT 0,
    sublendario   INTEGER NOT NULL DEFAULT 0,
    mitico        INTEGER NOT NULL DEFAULT 0,
    descricao     TEXT
);

CREATE TABLE habilidades (
    especie_numero INTEGER NOT NULL REFERENCES especies(numero),
    nome           TEXT NOT NULL,
    oculta         INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (especie_numero, nome)
);

CREATE TABLE fraquezas (
    especie_numero INTEGER NOT NULL REFERENCES especies(numero),
    tipo_atacante  TEXT NOT NULL REFERENCES tipos(nome),
    multiplicador  REAL NOT NULL,
    PRIMARY KEY (especie_numero, tipo_atacante)
);

CREATE TABLE locais (
    id        INTEGER PRIMARY KEY,
    nome      TEXT NOT NULL,
    descricao TEXT
);

CREATE TABLE local_tipos (
    local_id INTEGER NOT NULL REFERENCES locais(id),
    tipo     TEXT NOT NULL REFERENCES tipos(nome),
    PRIMARY KEY (local_id, tipo)
);

CREATE TABLE itens (
    id        INTEGER PRIMARY KEY,
    nome      TEXT NOT NULL,
    tipo      TEXT NOT NULL CHECK (tipo IN ('isca', 'faro')),
    descricao TEXT
);

CREATE TABLE inventario (
    item_id    INTEGER PRIMARY KEY REFERENCES itens(id),
    quantidade INTEGER NOT NULL CHECK (quantidade >= 0)
);

CREATE TABLE capturados (
    id             INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    especie_numero INTEGER NOT NULL REFERENCES especies(numero),
    apelido        TEXT,
    local_id       INTEGER REFERENCES locais(id),
    capturado_em   TEXT
);
"""
open(f"{OUT}/schema.sql", "w").write(schema)

# base.sql: dados que nao dependem de geracao
base = ["-- Dados base: tipos e locais"]
for t in TIPOS:
    base.append(f"INSERT INTO tipos (nome) VALUES ({q(t)});")
for lid, nome, desc, tipos in LOCAIS:
    base.append(f"INSERT INTO locais (id, nome, descricao) VALUES ({lid}, {q(nome)}, {q(desc)});")
    for t in tipos:
        base.append(f"INSERT INTO local_tipos (local_id, tipo) VALUES ({lid}, {q(t)});")
base.append("-- Itens e inventario inicial do jogador")
base.append("INSERT INTO itens (id, nome, tipo, descricao) VALUES (1, 'Isca de Pesquisa', 'isca', 'Revela uma pista extra sobre a criatura.');")
base.append("INSERT INTO itens (id, nome, tipo, descricao) VALUES (2, 'Isca de Faro', 'faro', 'Revela uma dica parcial do nome da criatura.');")
base.append("INSERT INTO inventario (item_id, quantidade) VALUES (1, 3);")
base.append("INSERT INTO inventario (item_id, quantidade) VALUES (2, 0);")
open(f"{OUT}/base.sql", "w").write("\n".join(base) + "\n")

# um seed por geracao
for g, grupo in df.groupby("geracao"):
    linhas = [f"-- Geracao {g}: {len(grupo)} especies"]
    for r in grupo.itertuples(index=False):
        d = r._asdict()
        n = int(d["national_number"])
        linhas.append(
            "INSERT INTO especies (numero, nome, geracao, tipo1, tipo2, hp, ataque, defesa, ataque_esp, defesa_esp, "
            "velocidade, taxa_captura, altura_m, peso_kg, lendario, sublendario, mitico, descricao) VALUES ("
            f"{n}, {q(d['english_name'])}, {g}, {q(d['primary_type'])}, {q(d['secondary_type'])}, "
            f"{q(d['hp'])}, {q(d['attack'])}, {q(d['defense'])}, {q(d['sp_attack'])}, {q(d['sp_defense'])}, "
            f"{q(d['speed'])}, {q(d['capture_rate'])}, {q(d['height_m'])}, {q(d['weight_kg'])}, "
            f"{q(d['is_legendary'])}, {q(d['is_sublegendary'])}, {q(d['is_mythical'])}, {q(d['description'])});"
        )
    for r in grupo.to_dict("records"):
        n = int(r["national_number"])
        for col, oculta in (("abilities_0", 0), ("abilities_1", 0), ("abilities_2", 0), ("abilities_hidden", 1)):
            if pd.notna(r[col]):
                linhas.append(f"INSERT INTO habilidades (especie_numero, nome, oculta) VALUES ({n}, {q(r[col])}, {oculta});")
        for t in TIPOS:
            linhas.append(f"INSERT INTO fraquezas (especie_numero, tipo_atacante, multiplicador) VALUES ({n}, {q(t)}, {q(r['against_' + t])});")
    open(f"{OUT}/gen{g}.sql", "w").write("\n".join(linhas) + "\n")
    print(f"gen{g}.sql: {len(grupo)} especies")
