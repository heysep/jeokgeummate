"""캡처를 한 장으로 모아 눈으로 본다: python scripts/qa/sheet.py <폭> <출력.png> <화면>..."""
import sys
from PIL import Image
w, out, names = sys.argv[1], sys.argv[2], sys.argv[3:]
ims = [Image.open(f'design/qa-cleanup/after-{n}-{w}.png').convert('RGB') for n in names]
s = Image.new('RGB', (sum(i.width + 30 for i in ims), max(i.height for i in ims)), (120, 120, 120))
x = 0
for i in ims:
    s.paste(i, (x, 0)); x += i.width + 30
s.thumbnail((2000, 2000)); s.save(out)
