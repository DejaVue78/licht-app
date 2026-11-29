# Macht aus einem Querformat-Bild zwei quadratische Icon-Varianten (512 px) für den Vergleich:
#   ganz: ganzes Bild, oben und unten mit der Randfarbe aufgefüllt
#   ring: auf den Leuchtring zugeschnitten, seitlich gekappt
# Aufruf: python icon_aus_bild.py <bild> <zielordner>
import sys
from pathlib import Path
from PIL import Image, ImageFilter

quelle, ziel = Path(sys.argv[1]), Path(sys.argv[2])
bild = Image.open(quelle).convert("RGB")
b, h = bild.size

# Variante „ganz“: Hintergrund aus dem stark weichgezeichneten, gestreckten Bild, darauf das ganze Bild
hg = bild.resize((512, 512), Image.LANCZOS).filter(ImageFilter.GaussianBlur(40))
vorne = bild.resize((512, round(512 * h / b)), Image.LANCZOS)
hg.paste(vorne, (0, (512 - vorne.height) // 2))
hg.save(ziel / "icon-var-ganz.png")

# Variante „ring“: mittleres Quadrat, etwas breiter als hoch gegriffen, damit beide Ringenden knapp drin sind
seite = min(b, round(h * 1.42))  # so breit, dass beide Ringenden mit etwas Luft drin sind
links = (b - seite) // 2
aus = bild.crop((links, 0, links + seite, h))
# Ränder oben/unten: derselbe Ausschnitt, aufs Quadrat gestreckt und stark weichgezeichnet, kein harter Übergang
q = aus.resize((seite, seite), Image.LANCZOS).filter(ImageFilter.GaussianBlur(30))
maske = Image.new("L", aus.size, 255)
rand = 24
for y in range(rand):  # weich einblenden
    wert = round(255 * (y + 1) / rand)
    for yy in (y, aus.height - 1 - y):
        maske.paste(wert, (0, yy, aus.width, yy + 1))
q.paste(aus, (0, (seite - h) // 2), maske)
q.resize((512, 512), Image.LANCZOS).save(ziel / "icon-var-ring.png")
print("geschrieben:", ziel / "icon-var-ganz.png", ziel / "icon-var-ring.png")
