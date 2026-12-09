"""Download the CC0 textures and HDRI the cabin renders use.

Run with any Python 3 (standard library only):

    python tools/cabin/fetch_assets.py

Textures come from ambientCG (2K JPG PBR sets) and the window light from a
Poly Haven HDRI, all CC0 (see CREDITS.md). Files land in tools/cabin/assets/,
which git ignores; re-running skips what is already there.
"""

import io
import json
import pathlib
import urllib.request
import zipfile

HERE = pathlib.Path(__file__).resolve().parent
ASSETS = HERE / "assets"
UA = {"User-Agent": "triplify-cabin-build/1.0"}

# Role in the cabin -> ambientCG asset id.
TEXTURES = {
    "fabric": "Fabric061",  # economy seat upholstery (tinted navy in the shader)
    "leather": "Leather030",  # business seats
    "plastic": "Plastic010",  # sidewall panels, bins, shrouds
    "carpet": "Carpet012",  # aisle and floor carpet
}
HDRI = "kloofendal_48d_partly_cloudy_puresky"  # sky only: no ground at altitude
HDRI_RES = "2k"


def get(url: str) -> bytes:
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r:
        return r.read()


def fetch_texture(role: str, asset: str) -> None:
    folder = ASSETS / role
    if folder.exists() and any(folder.glob("*_Color.jpg")):
        print(f"  {role}: {asset} already here")
        return
    data = get(f"https://ambientcg.com/get?file={asset}_2K-JPG.zip")
    folder.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        for name in z.namelist():
            # Colour, roughness, OpenGL normal, ambient occlusion, displacement.
            if name.lower().endswith(".jpg"):
                (folder / pathlib.Path(name).name).write_bytes(z.read(name))
    print(f"  {role}: {asset} ({len(data) / 1e6:.1f} MB)")


def fetch_hdri() -> None:
    target = ASSETS / f"{HDRI}_{HDRI_RES}.hdr"
    if target.exists():
        print(f"  hdri: {target.name} already here")
        return
    files = json.loads(get(f"https://api.polyhaven.com/files/{HDRI}"))
    url = files["hdri"][HDRI_RES]["hdr"]["url"]
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(get(url))
    print(f"  hdri: {target.name} ({target.stat().st_size / 1e6:.1f} MB)")


if __name__ == "__main__":
    print("Fetching CC0 cabin assets into", ASSETS)
    for role, asset in TEXTURES.items():
        fetch_texture(role, asset)
    fetch_hdri()
    print("Done.")
