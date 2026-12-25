"""Film versions of the GLBs: assets/<n>.glb -> assets/film/<n>.glb with textures cut to the size the film can actually show."""
import json,struct,io,sys,os,re
from PIL import Image
Image.MAX_IMAGE_PIXELS=None; ROOT='/home/claude/div/assets/'; os.makedirs(ROOT+'film',exist_ok=True)
RULES=[ # (file, role regex on the texture's use, image name regex, max width)
 ('body','color','front',3072),('body','.*','front',2048),('body','.*','rim',3072),('body','.*','.*',2048),('guard','color','.*',3072),('guard','.*','.*',2048),
 ('neck','color|normal','board',8192),('neck','.*','board',4096),('neck','color|normal','fret',2048),('neck','.*','fret',1024),('neck','.*','.*',4096),('headstock','color','.*',2048),('headstock','.*','.*',1024),
 ('pickups','color','.*',2048),('pickups','.*','.*',1024),('bridge','color','.*',2048),('bridge','.*','.*',1024),
 ('guy','color|normal','face',2048),('guy','color','hair|polo|torso_polo',2048),('guy','normal','polo',2048),('guy','.*','.*',1024),('.*','.*','.*',2048)]
def run(n):
    b=open(ROOT+n+'.glb','rb').read(); jl=struct.unpack('<I',b[12:16])[0]; J=json.loads(b[20:20+jl]); o=20+jl; bl=struct.unpack('<I',b[o:o+4])[0]; B=b[o+8:o+8+bl]
    role={}
    for m in J.get('materials',[]):
        p=m.get('pbrMetallicRoughness',{}); x=m.get('extensions',{}); cc=x.get('KHR_materials_clearcoat',{})
        for k,t in (('color',p.get('baseColorTexture')),('orm',p.get('metallicRoughnessTexture')),('normal',m.get('normalTexture')),('orm',m.get('occlusionTexture')),('orm',cc.get('clearcoatTexture')),('normal',cc.get('clearcoatNormalTexture')),('orm',cc.get('clearcoatRoughnessTexture')),('color',m.get('emissiveTexture'))):
            if t: tx=J['textures'][t['index']]; i=tx.get('source',tx.get('extensions',{}).get('EXT_texture_webp',{}).get('source')); role.setdefault(i,k)
    V=J['bufferViews']; img={im['bufferView']:i for i,im in enumerate(J.get('images',[])) if 'bufferView' in im}; out=bytearray(); px=0; log=[]
    for vi,v in enumerate(V):
        d=B[v.get('byteOffset',0):v.get('byteOffset',0)+v['byteLength']]
        if vi in img:
            i=img[vi]; im=J['images'][i]; k=role.get(i,'color'); I=Image.open(io.BytesIO(d)); w,h=I.size; mx=next(r[3] for r in RULES if re.fullmatch(r[0],n) and re.search(r[1],k) and re.search(r[2],im.get('name','')))
            I=I.convert('RGBA' if I.mode in('RGBA','LA') and k=='color' and I.getextrema()[-1][0]<250 else 'RGB'); mw=max(w,h)
            if mw>mx: s=mx/mw; I=I.resize((max(1,round(w*s)),max(1,round(h*s))),Image.LANCZOS)
            f=io.BytesIO(); 
            if I.mode=='RGBA': I.save(f,'PNG',compress_level=3); im['mimeType']='image/png'
            else: I.save(f,'JPEG',quality=93 if k=='color' else 96,subsampling=0 if k!='color' else 1); im['mimeType']='image/jpeg'
            d=f.getvalue(); px+=I.size[0]*I.size[1]; log.append(f"{im.get('name','?')[:26]}:{k}:{w}>{I.size[0]}")
        while len(out)%4: out+=b'\0'
        v['byteOffset']=len(out); v['byteLength']=len(d); v['buffer']=0; out+=d
    while len(out)%4: out+=b'\0'
    J['buffers']=[{'byteLength':len(out)}]; js=json.dumps(J,separators=(',',':')).encode(); js+=b' '*(-len(js)%4); data=b'glTF'+struct.pack('<II',2,12+8+len(js)+8+len(out))+struct.pack('<II',len(js),0x4E4F534A)+js+struct.pack('<II',len(out),0x004E4942)+bytes(out)
    open(ROOT+'film/'+n+'.glb.tmp','wb').write(data); os.replace(ROOT+'film/'+n+'.glb.tmp',ROOT+'film/'+n+'.glb'); print(f'{n}: {len(b)/1e6:.0f} -> {len(data)/1e6:.0f} MB, texture memory {px*4*1.33/1e6:.0f} MB'); 
    if '-v' in sys.argv: print('   ',' '.join(log))
for n in [a for a in sys.argv[1:] if a!='-v'] or ['body','guard','neck','headstock','pickups','bridge','guy','stage']: run(n)
