# Builds server/game-files: real lesson files (paid content: API image only, never the public web repo),
# page renders for the in-app viewer and thumbnails. Only files verified against the school catalog are included.
import json, os, re, shutil, subprocess, tempfile, glob
from PIL import Image
S='/workspace/smm-stand/server'; OUT=S+'/game-files'; SL=S+'/game-slides'
cat={int(l['id']):l for l in json.load(open('/workspace/secure/game-files-src/prodcat/catalog.json'))['lessons']}
LEC=json.load(open(S+'/game-content/lectures.json'))
SRC={1:'/workspace/vps/bundle/smm/data/materials/lesson-1/',2:'/workspace/vps/bundle/smm/data/materials/lesson-2/',3:'/workspace/vps/bundle/smm/data/materials/lesson-3/',4:'/workspace/secure/game-files-src/prod/lesson-4/',5:'/workspace/secure/game-files-src/prod/lesson-5/',6:'/workspace/secure/game-files-src/prod/lesson-6/'}
# verified by size AND by the document's own heading (see mat_match.py); PPTX skipped: 70–90 MB, same slides as the PDF
OK={1:['lecture','workbook'],2:['lecture','workbook','m1','m2','m3','m4'],3:['lecture','workbook','m1','m2','m3','m4'],4:['presentation','m1','m2','m3'],5:['lecture','m1','m2'],6:['presentation','m1','m2','m3','m4','m5']}
GEN_PRES={1,2,3,5}  # school PDF not on hand: rebuilt from the same slides the deck viewer shows
PW=1240; TW=480
def webp(im,path,w,q):
  im=im.convert('RGB'); 
  if im.width>w: im=im.resize((w,round(im.height*w/im.width)),Image.LANCZOS)
  im.save(path,'WEBP',quality=q,method=5); return im.size
def pdf_pages(pdf,d):
  tmp=tempfile.mkdtemp(); subprocess.run(['pdftoppm','-r','110','-png',pdf,tmp+'/p'],check=True)
  fs=sorted(glob.glob(tmp+'/p*.png'),key=lambda f:int(re.findall(r'(\d+)\.png$',f)[0])); sz=None
  for i,f in enumerate(fs):
    s=webp(Image.open(f),f'{d}/{i+1:02d}.webp',PW,72); sz=sz or s
    if i==0: webp(Image.open(f),f'{d}/t.webp',TW,70)
  shutil.rmtree(tmp); return len(fs),sz
shutil.rmtree(OUT,ignore_errors=True); os.makedirs(OUT)
man={}
for op in range(1,7):
  c=cat[op]; ents={}
  for key in ('presentation','lecture','workbook'):
    if (c.get(key) or {}).get('download'): ents[key]=c[key]
  for i,e in enumerate(c.get('materials') or []): ents[f'm{i+1}']=e
  files=[]; missing=[]; os.makedirs(f'{OUT}/{op}')
  # keep the order the briefing already shows (lectures.json), matched by title+format
  for lf in LEC[str(op)]['files']:
    nt=lambda t: re.sub(r'\s*\(\d+\)$','',t.strip())
    key='lecture' if lf['title']=='Лекция' and 'lecture' in ents else next((k for k,e in ents.items() if nt(e['title'])==nt(lf['title']) and e['format']==lf['format']),None)
    ok = key in OK[op] or (key=='presentation' and op in GEN_PRES)
    if not ok: missing.append({'title':lf['title'],'format':lf['format']}); continue
    e=ents[key]; fmt=e['format'].upper(); ext=fmt.lower(); d=f'{OUT}/{op}/{key}'; os.makedirs(d)
    dst=f'{OUT}/{op}/{key}.{ext}'; name=re.sub(r' \(\d+\)(?=\.\w+$)','',e.get('filename') or '') or f"{e['title']}.{ext}"; gen=False
    if key=='presentation' and op in GEN_PRES:
      n=len(json.load(open(SL+'/slides.json'))[str(op)]); ims=[Image.open(f'{SL}/{op}/{k:02d}.webp').convert('RGB') for k in range(1,n+1)]
      ims[0].save(dst,'PDF',save_all=True,append_images=ims[1:],resolution=150,quality=82); gen=True
      name=f"Урок {op:02d} — презентация.pdf"
    else:
      shutil.copy(SRC[op]+e['download'].split(f'lesson-{op}/')[1],dst)
    kind='other'; pages=0; wh=None; slides=False
    if key=='presentation':  # pages = the deck's slides (already served to signed-in players)
      kind='pdf'; slides=True; pages=len(json.load(open(SL+'/slides.json'))[str(op)]); wh=[1600,900]; webp(Image.open(f'{SL}/{op}/01.webp'),f'{d}/t.webp',TW,70)
    elif fmt=='PDF': kind='pdf'; pages,wh=pdf_pages(dst,d)
    elif fmt=='DOCX':
      tmp=tempfile.mkdtemp(); subprocess.run(['soffice','--headless','--convert-to','pdf','--outdir',tmp,dst],check=True,capture_output=True,timeout=300)
      kind='doc'; pages,wh=pdf_pages(glob.glob(tmp+'/*.pdf')[0],d); shutil.rmtree(tmp)
    elif fmt in ('PNG','JPG','JPEG','WEBP'):
      kind='image'; im=Image.open(dst); wh=list(webp(im,f'{d}/01.webp',2000,85)); webp(im,f'{d}/t.webp',TW,70); pages=1
    files.append({'id':key,'title':lf['title'],'format':fmt,'bytes':os.path.getsize(dst),'name':name,'kind':kind,'pages':pages,'slides':slides,'w':wh[0] if wh else 0,'h':wh[1] if wh else 0,'gen':gen})
    print(op,key,fmt,kind,pages,os.path.getsize(dst),name)
  man[op]={'files':files,'missing':missing}
  print(op,'missing',[m['title'] for m in missing])
json.dump(man,open(OUT+'/manifest.json','w'),ensure_ascii=False,indent=1)
