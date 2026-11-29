# Erzeugt icon-180.png und icon-512.png (dunkle Fläche, orangefarbenes Lichtband) ohne Zusatzpakete.
import struct, zlib
from pathlib import Path

ZIEL = Path(__file__).resolve().parent.parent / "app"


def png(groesse, pfad):
    hg, band = (0x15, 0x15, 0x15), (0xE8, 0x59, 0x0C)
    x0, x1 = groesse * 96 // 512, groesse * 416 // 512
    y0, y1 = groesse * 240 // 512, groesse * 272 // 512
    r = (y1 - y0) / 2
    zeilen = bytearray()
    for y in range(groesse):
        zeilen.append(0)
        for x in range(groesse):
            drin = y0 <= y < y1 and x0 <= x < x1
            if drin:  # abgerundete Enden
                cy = (y0 + y1) / 2
                if x < x0 + r and (x - (x0 + r)) ** 2 + (y + .5 - cy) ** 2 > r * r: drin = False
                if x >= x1 - r and (x - (x1 - r)) ** 2 + (y + .5 - cy) ** 2 > r * r: drin = False
            zeilen += bytes(band if drin else hg)

    def block(typ, daten):
        return struct.pack(">I", len(daten)) + typ + daten + struct.pack(">I", zlib.crc32(typ + daten) & 0xFFFFFFFF)

    roh = b"\x89PNG\r\n\x1a\n" + block(b"IHDR", struct.pack(">IIBBBBB", groesse, groesse, 8, 2, 0, 0, 0)) \
        + block(b"IDAT", zlib.compress(bytes(zeilen), 9)) + block(b"IEND", b"")
    pfad.write_bytes(roh)


for g in (180, 512):
    png(g, ZIEL / f"icon-{g}.png")
    print("geschrieben:", ZIEL / f"icon-{g}.png")
