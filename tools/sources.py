"""Fetch source data for the offline landscape. Play only needs public/."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import subprocess, os, json

ROOT = Path(__file__).resolve().parents[1]
# The runtime projection and the two baked surveys share one sun.
DAYLIGHT = json.loads((ROOT/'src/daylight.json').read_text())
DEM = ROOT / '.cache/dem'
RAW = ROOT / '.cache/raw'
TEX = ROOT / 'public/textures'
for p in DEM, RAW, TEX: p.mkdir(exist_ok=True, parents=True)
def fetch(url,path):
    if not path.exists():
        subprocess.run(['curl','-fsSL','--retry','3','-o',str(path)+'.temp',url],check=True)
        os.rename(str(path)+'.temp',path)
        print(path.name, path.stat().st_size // 1024, 'KiB',flush=True)

def surface(name):
    for channel in (['diff','nor_gl','rough'] if name=='asphalt_02' else ['diff','nor_gl']):
        frm='jpg'
        src=f'{name}_{channel}_2k.{frm}'
        try: fetch(f'https://dl.polyhaven.org/file/ph-assets/Textures/{frm}/2k/{name}/{src}',RAW/src)
        except subprocess.CalledProcessError: print('skip',src)
def relief(tile):
    import rasterio, numpy as np
    url='https://nz-elevation.s3.ap-southeast-2.amazonaws.com/new-zealand/new-zealand/dem_1m/2193/'
    out=DEM/(tile+'.npy')
    if not out.exists():
        with rasterio.open(url+tile+'.tiff') as src:
            data=src.read(1,out_shape=(4500,3000))
            print(tile,data.min(),data.max(),flush=True)
            np.save(out,data)
if __name__=='__main__':
    with ThreadPoolExecutor(5) as pool:
        jobs=[pool.submit(relief,tile) for tile in ['BX15','BX16','BY15','BY16']]
        jobs += [pool.submit(surface,key) for key in ('asphalt_02','marble_cliff_05','aerial_grass_rock','withered_grass','rock_face_03','rocky_terrain_02','brown_leather','tarred_gravel','gravel_ground_01','snow_01')]
        for job in jobs: job.result()
