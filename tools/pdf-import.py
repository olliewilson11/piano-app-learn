"""Local helper for a trusted PDF and a separately installed Audiveris CLI."""
import argparse
from pathlib import Path
import shutil
import subprocess
import tempfile

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("pdf", type=Path)
parser.add_argument("--audiveris", default="audiveris", help="Audiveris executable")
args = parser.parse_args()
pdf = args.pdf.resolve()
if not pdf.is_file() or pdf.suffix.lower() != ".pdf":
    parser.error("Select one PDF score.")
if not shutil.which(args.audiveris):
    parser.error("Install Audiveris first or specify its executable with --audiveris.")
with tempfile.TemporaryDirectory() as folder:
    out = Path(folder)
    subprocess.run([args.audiveris, "-batch", "-export", "-output", str(out), "--", str(pdf)],
                   check=True, timeout=900)
    scores = [p for p in out.rglob("*") if p.suffix.lower() in (".mxl", ".musicxml")]
    if not scores:
        parser.error("Audiveris did not export any scores. Review the PDF in its desktop editor.")
    for i, score in enumerate(sorted(scores), 1):
        target = pdf.with_name(f"{pdf.stem}-review-{i}{score.suffix}")
        with target.open("xb") as dest, score.open("rb") as src:
            shutil.copyfileobj(src, dest)
        print("Compare against the PDF, correct any errors, then use Add a piece:", target)
