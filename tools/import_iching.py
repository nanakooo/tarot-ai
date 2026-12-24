from pathlib import Path
import json, zipfile, subprocess, tempfile, re
from concurrent.futures import ThreadPoolExecutor
ROOT=Path(__file__).resolve().parents[1]
archive=next(ROOT.glob('*64*.zip'))
dest=ROOT/'frontend/public/cards/iching'
dest.mkdir(parents=True,exist_ok=True)
trigrams={'乾':'111','兑':'110','离':'101','震':'100','巽':'011','坎':'010','艮':'001','坤':'000'}
with zipfile.ZipFile(archive) as z:
    data=json.loads(z.read(next(n for n in z.namelist() if n.endswith('.json'))))
    rows=data['hexagrams']
    assert [r['no'] for r in rows]==list(range(1,65))
    assert len({r['guaxiang'] for r in rows})==64
    for r in rows:
        assert r['guaxiang']==trigrams[r['lower']]+trigrams[r['upper']],r['name']
        assert r['file'].split('/')[-1]==f"{r['no']:02}_{r['name']}.png"
    # 转码仅为了网页传输；原始 PNG 和牌面构图均保留不修改。
    def convert(row):
        member=next(n for n in z.namelist() if n.endswith('/'+row['file']))
        out=dest/f"i{row['no']:02}.webp"
        with tempfile.TemporaryDirectory() as temp:
            src=Path(temp)/'source.png'
            src.write_bytes(z.read(member))
            subprocess.run(['ffmpeg','-v','error','-y','-i',str(src),'-vf','scale=768:-2','-c:v','libwebp','-quality','88','-threads','1',str(out)],check=True)
        assert out.stat().st_size>1000
    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(convert,rows))
    (ROOT/'knowledge/iching_source.json').write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
print('64 image filenames and unique hexagram lines validated.')
