"""Build library filters from the written notation. No extra Python packages."""
import json
from pathlib import Path
import xml.etree.ElementTree as ET
import zipfile

root = Path(__file__).resolve().parents[1] / "pieces"
facts = {}
for path in sorted(root.rglob("*")):
    if path.suffix == ".mxl":
        with zipfile.ZipFile(path) as archive:
            entry = ET.fromstring(archive.read("META-INF/container.xml")).find(".//{*}rootfile")
            score = ET.fromstring(archive.read(entry.get("full-path")))
    elif path.suffix == ".musicxml":
        score = ET.parse(path).getroot()
    else:
        continue
    fifths = int(score.findtext(".//key/fifths", "0"))
    signature = "No sharps or flats" if not fifths else str(abs(fifths)) + (" sharp" if fifths > 0 else " flat") + ("" if abs(fifths)==1 else "s")
    staff = {n.findtext("staff","1") for n in score.findall(".//note") if n.find("pitch") is not None}
    voices = {(n.findtext("staff","1"), n.findtext("voice","1")) for n in score.findall(".//note") if n.find("pitch") is not None}
    harmony = len(voices)>len(staff) or score.find(".//note/chord") is not None
    skill = "Chords" if harmony else "Melody only" if len(staff)==1 else "Two hands"
    facts[path.relative_to(root).as_posix()] = dict(signature=signature, bars=len(score.find("part").findall("measure")), skill=skill)
(root / "library" / "facts.json").write_text(json.dumps(facts,indent=2)+"\n")
