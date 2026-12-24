"""Crea un .xlsx con la hoja WEB de un campeonato por equipos (contrato 2.0) a partir de sus celdas {"A1": "2.0", ...}
(pruebas/equipos_ejemplo.cjs). Solo sirve para probar publicar.html: el .xlsx no se sube al repo.
Uso: python3 hacer_xlsx_equipos.py celdas.json salida.xlsx"""
import json, sys
from openpyxl import Workbook

wb = Workbook()
ws = wb.active
ws.title = 'WEB'
with open(sys.argv[1], encoding='utf-8') as f:
    for ref, valor in json.load(f).items():
        ws[ref] = valor
wb.save(sys.argv[2])
