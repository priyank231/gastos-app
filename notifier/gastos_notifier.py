"""Avisos push de la app de gastos (v39). Se ejecuta en el mini PC, como el backend de trading.

Escucha los movimientos nuevos de los grupos compartidos (groups/{gid}/entries) y avisa por FCM web push
a los móviles de las DEMÁS cuentas del grupo (push_tokens). Solo informa: no cambia ningún dato de la app.
Si este programa está apagado, la app funciona igual; solo no llegan avisos (y lo añadido mientras tanto no se avisa).

Uso:  py gastos_notifier.py            (deja la ventana abierta; Ctrl+C para parar)
      py gastos_notifier.py --prueba   (manda un aviso de prueba a todos los móviles dados de alta y termina)
Necesita la cuenta de servicio del proyecto gastos-pareja-42b1f en cuenta-servicio.json (junto a este archivo)
o en la ruta de la variable GASTOS_SA. Nunca la subas a git.
"""
from __future__ import annotations

import logging
import os
import sys
import threading
import time
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
log = logging.getLogger("gastos-avisos")
BAD_TOKEN = {"UnregisteredError", "SenderIdMismatchError"}   # móvil dado de baja o token de otro proyecto


# ---------- lógica pura (probada en test_notifier.py) ----------
def eur(x: Any) -> str:
    """23.5 -> '23,50 €' (con punto de miles)."""
    s = f"{float(x):,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return f"{s} €"


def author_of(entry: dict) -> str:
    """Persona del grupo que lo registró (si es antiguo y no lo guarda, quien pagó)."""
    return entry.get("by") or entry.get("payerId") or ""


def name_of(group: dict, member_id: str) -> str:
    for m in group.get("members") or []:
        if isinstance(m, dict) and m.get("id") == member_id:
            return str(m.get("name") or "Alguien")
    return "Alguien"


def recipients(group: dict, entry: dict) -> list[str]:
    """Cuentas del grupo que deben recibir el aviso: todas menos la de quien lo añadió."""
    uids = [u for u in (group.get("uids") or []) if isinstance(u, str)]
    who = group.get("who") or {}
    me = author_of(entry)
    return [u for u in uids if not me or who.get(u) != me]


def should_notify(entry: dict) -> bool:
    return bool(entry) and not entry.get("deleted") and float(entry.get("amount") or 0) > 0


def message(group: dict, entry: dict) -> dict[str, str]:
    """Mensaje solo de datos: el service worker de la app lo muestra."""
    who = name_of(group, author_of(entry))
    title = str(group.get("name") or "Gastos compartidos")[:40]
    if entry.get("settle"):
        method = f" por {entry['method']}" if entry.get("method") else ""
        body = f"{who} registró un pago de {eur(entry['amount'])}{method}"
    else:
        extra = " · ".join(x for x in (entry.get("category"), entry.get("place")) if x)
        body = f"{who} añadió {eur(entry['amount'])}" + (f" · {extra}" if extra else "")
    return {"title": title, "body": body[:180], "tag": str(entry.get("id") or "")[:40], "url": "./"}


# ---------- Firebase ----------
class Notifier:
    def __init__(self) -> None:
        import firebase_admin
        from firebase_admin import credentials, firestore

        sa = Path(os.environ.get("GASTOS_SA") or HERE / "cuenta-servicio.json")
        if not sa.exists():
            sys.exit(f"Falta la cuenta de servicio: {sa}")
        self.app = firebase_admin.initialize_app(credentials.Certificate(str(sa)), name="gastos")
        self.db = firestore.client(app=self.app)
        self.ready = False
        self.watch = None

    def tokens_for(self, uids: list[str]) -> list[tuple[str, str]]:
        from google.cloud.firestore_v1.base_query import FieldFilter

        out: list[tuple[str, str]] = []
        for i in range(0, len(uids), 30):           # 'in' admite hasta 30 valores
            q = self.db.collection("push_tokens").where(filter=FieldFilter("uid", "in", uids[i:i + 30]))
            out += [(d.id, d.get("token")) for d in q.stream() if d.get("token")]
        return out

    def send(self, tokens: list[tuple[str, str]], msg: dict[str, str]) -> None:
        from firebase_admin import messaging

        if not tokens:
            return
        m = messaging.MulticastMessage(tokens=[t for _, t in tokens], data=msg,
                                       webpush=messaging.WebpushConfig(headers={"Urgency": "high", "TTL": "86400"}))
        res = messaging.send_each_for_multicast(m, app=self.app)
        for (doc_id, _), r in zip(tokens, res.responses):
            if r.success:
                continue
            kind = type(r.exception).__name__
            log.warning("Fallo al enviar a %s: %s %s", doc_id[:8], kind, getattr(r.exception, "code", ""))
            if kind in BAD_TOKEN:                       # móvil dado de baja: se borra su token
                self.db.collection("push_tokens").document(doc_id).delete()
        log.info("Aviso enviado (%d/%d): %s", res.success_count, len(tokens), msg["body"])

    def handle(self, gid: str, entry: dict) -> None:
        if not should_notify(entry):
            return
        g = self.db.collection("groups").document(gid).get()
        if not g.exists:
            return
        group = g.to_dict() or {}
        uids = recipients(group, entry)
        if uids:
            self.send(self.tokens_for(uids), message(group, entry))

    def on_snapshot(self, _docs, changes, _read_time) -> None:
        if not self.ready:                               # la primera vez solo memoriza (nada de avisos antiguos)
            self.ready = True
            log.info("Escuchando %d movimientos existentes. Esperando nuevos…", len(changes))
            return
        for ch in changes:
            if ch.type.name != "ADDED":
                continue
            ref = ch.document.reference
            parent = ref.parent.parent                   # groups/{gid}
            if parent is None or ref.parent.id != "entries" or parent.parent.id != "groups":
                continue
            try:
                self.handle(parent.id, ch.document.to_dict() or {})
            except Exception:                            # noqa: BLE001 - un aviso fallido no para el resto
                log.exception("No se pudo avisar de %s", ref.path)

    def start(self) -> None:
        self.ready = False
        self.watch = self.db.collection_group("entries").on_snapshot(self.on_snapshot)

    def run(self) -> None:
        self.start()
        while True:                                      # si se corta la escucha (sin internet), se vuelve a abrir
            time.sleep(60)
            if getattr(self.watch, "_closed", False):
                log.warning("Escucha cerrada; reabriendo…")
                self.start()

    def test(self) -> None:
        toks = [(d.id, d.get("token")) for d in self.db.collection("push_tokens").stream() if d.get("token")]
        print(f"Móviles dados de alta: {len(toks)}")
        self.send(toks, {"title": "Gastos", "body": "Aviso de prueba desde el mini PC", "tag": "prueba", "url": "./"})


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s",
                        handlers=[logging.StreamHandler(), logging.FileHandler(HERE / "avisos.log", encoding="utf-8")])
    n = Notifier()
    if "--prueba" in sys.argv:
        n.test()
        return
    threading.excepthook = lambda a: log.error("Error en la escucha: %s", a.exc_value)
    n.run()


if __name__ == "__main__":
    main()
