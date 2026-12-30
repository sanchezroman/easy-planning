import fitz, sys, os

src, outdir, dpi = sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 110
os.makedirs(outdir, exist_ok=True)
doc = fitz.open(src)
print(f"{os.path.basename(src)}: {doc.page_count} pages, {doc[0].rect.width:.0f}x{doc[0].rect.height:.0f}pt")
for i, page in enumerate(doc):
    pix = page.get_pixmap(dpi=dpi)
    p = os.path.join(outdir, f"p{i+1:02d}.png")
    pix.save(p)
    print(p, f"{pix.width}x{pix.height}")
doc.close()
