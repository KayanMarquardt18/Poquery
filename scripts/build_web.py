"""Prepara a pasta web/: copia os SQL do banco, gera os puzzles e (se existir) copia o motor PGlite.

Uso (na raiz do projeto):  python scripts/build_web.py
Depois:                     cd web && python -m http.server 8000   ->  http://localhost:8000
"""
import json
import shutil
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / "scripts"))
import gerar_pistas as gp  # noqa: E402

WEB = RAIZ / "web"
DATA = WEB / "data"
DATA.mkdir(parents=True, exist_ok=True)

# 1) SQL do banco
for nome in ("schema", "base", "gen1", "gen2", "gen3"):
    shutil.copy(RAIZ / "db" / f"{nome}.sql", DATA / f"{nome}.sql")

# 2) puzzles (so o que a pagina precisa mostrar)
d = gp.carregar(RAIZ / "data" / "pokemon.csv", 3)
res = gp.gerar_todos(d)
enxuto = {}
for dif in ("facil", "dificil"):
    enxuto[dif] = [
        {
            "n": p["alvo_numero"],
            "nome": p["alvo_nome"],
            "pistas": [x["texto"] for x in p["pistas"]],
            "faro": p["faro"]["texto"] if p["faro"] else None,
        }
        for p in res[dif]
    ]
(DATA / "puzzles.json").write_text(json.dumps(enxuto, ensure_ascii=False), encoding="utf-8")
print({k: len(v) for k, v in enxuto.items()}, "puzzles em web/data/puzzles.json")

# 3) motor PGlite (so o necessario para rodar no navegador)
origem = RAIZ / "node_modules" / "@electric-sql" / "pglite" / "dist"
destino = WEB / "vendor" / "pglite"
if origem.exists():
    if destino.exists():
        shutil.rmtree(destino)
    destino.mkdir(parents=True)
    for f in origem.iterdir():
        if f.is_file() and not f.name.endswith((".map", ".tar.gz", ".d.ts", ".d.cts", ".cjs")):
            shutil.copy(f, destino / f.name)
    print("PGlite copiado para web/vendor/pglite")
else:
    print("node_modules nao encontrado: rode 'npm install' para copiar o PGlite (ou mantenha web/vendor/ ja existente).")
