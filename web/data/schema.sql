-- PoQuery: schema do banco (dialeto Postgres, roda no PGlite)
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
