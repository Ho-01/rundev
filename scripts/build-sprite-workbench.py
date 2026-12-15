"""Offline-only Forge pipeline. Never calls media routes or reads API credentials."""
import argparse
import hashlib
import json
import math
import os
import runpy
from pathlib import Path
import shutil
import subprocess
import sys
import time
import zipfile
from PIL import Image, ImageDraw
import numpy as np
from scipy import ndimage as ndi

ROOT = Path(__file__).resolve().parents[1]
FORGE = Path.home() / '.codex/tools/agent-sprite-forge'
OUT = ROOT / 'artifacts/sprite-workbench'
MASTER = ROOT / 'src/assets/runners/master'
NORMAL = ROOT / 'src/assets/runners/normalized'
RETOUCHED = ROOT / 'src/assets/runners/retouched'
MOTION = json.loads((ROOT/'src/content/runner-motion.json').read_text(encoding='utf-8'))
ACTIONS = {
    'idle': (['01.png', '02.png', '03.png', '04.png'], [620, 180, 620, 180]),
    'roaming': (['roam.png', 'roam-02.png', 'roam-03.png', 'roam-04.png'], [170]*4),
    'grabbed': (['grabbed.png', 'grabbed-2.png', 'grabbed-3.png'], [300]*3),
    'feeding': (['feed-ready.png', 'feed-bite.png', 'feed-chew.png', 'feed-swallow.png'], [500, 200, 200, 280]),
}
NAMES = {'coding-cat':'코딩 고양이', 'coding-shrimp':'코딩 새우', 'coding-chubby-cat':'뚱냥이', 'coding-vtuber':'핑크 버튜버', 'coding-vtuber/pool-party':'버튜버 · Pool Party', 'coding-vtuber/santa':'버튜버 · 산타', 'coding-hacker':'블루 해커'}
NAMES['coding-chubby-cat/teddy-hoodie']='뚱냥이 · 곰돌이 후드'
NAMES['coding-chubby-cat/cheese-cutlet']='뚱냥이 · 뚱뚱치즈까스'
NAMES.update({'coding-cat/space-cat':'코딩 고양이 · 우주냥','coding-shrimp/crispy-shrimp':'코딩 새우 · 바삭새우'})
NAMES['coding-hacker/pool-party']='블루 해커 · 수영장 파티'
TRIALS = {}
# Match the pool outfit's wider seated camera and board framing to the base body.
# Every frame of an action shares one scale and anchor; source poses stay intact.
ACTION_CAMERA_SCALE = {
    'coding-chubby-cat/cheese-cutlet': {'idle': 1.08, 'feeding': 1.08, 'roaming': 1.12, 'grabbed': 1.02},
    'coding-vtuber/pool-party': {'idle': 1.24, 'feeding': 1.20, 'roaming': 1.08, 'grabbed': 1.08},
    # Held runtime scale is 1.2 versus the base shrimp's 1.5; compare final size.
    'coding-shrimp/crispy-shrimp': {'idle': .78, 'feeding': .68, 'roaming': .94, 'grabbed': .76},
}
ACTION_CAMERA_BOTTOM = {'coding-shrimp/crispy-shrimp': {'idle': 182}}

def action_files(variant, action):
    profile=MOTION['runners'][variant]
    return profile.get({'roaming':'walkFiles','feeding':'feedFiles'}.get(action,''),ACTIONS[action][0])

def run(script, *args):
    # Explicit whitelist, no auto/API/video-generation route can be invoked here.
    allowed = {'generate2dsprite/scripts/scale_frames.py', 'generate2dsprite/scripts/assemble_frames.py', 'video2dsprite/scripts/pixel_motion.py'}
    if script not in allowed:
        raise ValueError('Not an offline script')
    result = subprocess.run([sys.executable, str(FORGE/'skills'/script), *map(str,args)], capture_output=True, text=True, encoding='utf-8', env={**os.environ, 'PYTHONUTF8':'1'})
    if result.returncode:
        raise RuntimeError(result.stderr + result.stdout)
    return result.stdout

def bounds(im):
    return im.getchannel('A').point(lambda x: 255 if x > 32 else 0).getbbox()

def clean_runtime(variant, manifest, base_dir=NORMAL):
    paths=[base_dir/variant/f for action in ACTIONS for f in action_files(variant,action)]
    if not variant.startswith('coding-chubby-cat'):
        reduced=[Image.open(p).convert('RGBA').resize((128,128),Image.Resampling.BOX) for p in paths]
        palette_sheet=Image.new('RGB',(128*len(paths),128))
        for i,im in enumerate(reduced): palette_sheet.paste(im.convert('RGB'),(i*128,0))
        palette=palette_sheet.quantize(colors=61 if variant=='coding-shrimp/crispy-shrimp' else 64,dither=Image.Dither.NONE)
        if variant=='coding-shrimp/crispy-shrimp':
            # The small cyan tear must survive the otherwise overwhelmingly warm palette.
            palette.putpalette(palette.getpalette()[:61*3]+[84,141,167,140,190,214,200,232,246]+[0,0,0]*(256-64))
        for p,im in zip(paths,reduced):
            a=np.array(im);soft_before=int(((a[:,:,3]>0)&(a[:,:,3]<255)).sum())
            mask=a[:,:,3]>=128; labels,n=ndi.label(mask,np.ones((3,3))); counts=np.bincount(labels.ravel());counts[0]=1000000
            isolated=np.isin(labels,np.where(counts<=1)[0]);mask[isolated]=False
            colored=im.convert('RGB').quantize(palette=palette,dither=Image.Dither.NONE).convert('RGBA')
            colored.putalpha(Image.fromarray(np.where(mask,255,0).astype(np.uint8)))
            colored=colored.resize((256,256),Image.Resampling.NEAREST);colored.save(p)
            record=next(r for r in manifest['records'] if r['variant']==variant and r['file']==p.name)
            record.update({'softAlphaBefore':soft_before,'softAlphaAfter':0,'isolatedPixelsRemoved':int(isolated.sum()),'logicalGrid':128,'paletteColors':64})
    if variant=='coding-hacker':
        idle=Image.open(NORMAL/variant/'01.png').convert('RGBA')
        files=action_files(variant,'feeding')
        first=Image.open(NORMAL/variant/files[0]).convert('RGBA')
        dy=2*round((bounds(idle)[3]-bounds(first)[3])/2)
        panel_box=runpy.run_path(str(ROOT/'scripts/prepare-runner-retouches.py'))['panel_box']
        left,top,right,bottom=panel_box(idle)
        region=(2*(left//2)-2,2*(top//2)-2,2*((right+1)//2)+2,2*((bottom+1)//2)+2)
        for file in files[:-1]:
            frame=Image.open(NORMAL/variant/file).convert('RGBA');aligned=Image.new('RGBA',frame.size)
            aligned.alpha_composite(frame,(0,dy));aligned.paste(idle.crop(region),region);aligned.save(NORMAL/variant/file)
        shutil.copy2(NORMAL/variant/'01.png',NORMAL/variant/'feed-rest.png')
    for p in paths:
        record=next(r for r in manifest['records'] if r['variant']==variant and r['file']==p.name)
        record['outputSha256']=hashlib.sha256(p.read_bytes()).hexdigest()
        record['bounds']=bounds(Image.open(p).convert('RGBA'))

def exports(frames, durations, dest):
    dest.mkdir(parents=True, exist_ok=True)
    for stale in dest.glob('[0-9][0-9].png'):
        if int(stale.stem)>=len(frames):stale.unlink()
    for i, frame in enumerate(frames):
        frame.save(dest/f'{i:02}.png')
    sheet = Image.new('RGBA', (frames[0].width*len(frames), frames[0].height))
    for i, frame in enumerate(frames):
        sheet.paste(frame, (i*frame.width,0))
    sheet.save(dest/'sheet.png')
    # One shared palette prevents color flicker; index zero is always transparent.
    rgb = Image.new('RGB',sheet.size,(20,20,24)); rgb.paste(sheet,mask=sheet.getchannel('A'))
    palette = rgb.quantize(colors=255).getpalette()[:765]
    pal = Image.new('P',(1,1)); pal.putpalette([0,0,0]+palette)
    gifs = []
    for frame in frames:
        colored = Image.new('RGB',frame.size,(20,20,24)); colored.paste(frame,mask=frame.getchannel('A'))
        quant = colored.quantize(palette=pal,dither=Image.Dither.NONE)
        # Reserve zero even if nearest-color lookup selected it for an opaque pixel.
        indices = bytearray(quant.tobytes()); alpha = frame.getchannel('A').tobytes()
        for i,a in enumerate(alpha): indices[i] = 0 if a<128 else max(1,indices[i])
        quant.frombytes(bytes(indices)); quant.info['transparency']=0; gifs.append(quant)
    gifs[0].save(dest/'animation.gif',save_all=True,append_images=gifs[1:],duration=durations,loop=0,transparency=0,disposal=2,optimize=False)
    (dest/'animation.json').write_text(json.dumps({'canvas':list(frames[0].size),'durationsMs':durations,'frames':[f'{i:02}.png' for i in range(len(frames))]},indent=2),encoding='utf-8')

def rendered_exports(variant):
    """Bake the same clips as the runtime; preserve the original poses and pixels."""
    def load(action,index): return Image.open(OUT/'improved'/variant/action/f'{index:02}.png').convert('RGBA')
    def pose(im,dx=0,dy=0,flip=False,display_scale=1,angle=0):
        if flip: im=im.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        size=round(256*display_scale)
        if size!=256: im=im.resize((size,size),Image.Resampling.NEAREST)
        canvas=Image.new('RGBA',(512,512));canvas.alpha_composite(im,((512-size)//2,(512-size)//2))
        if angle: canvas=canvas.rotate(-angle,resample=Image.Resampling.BICUBIC)
        moved=Image.new('RGBA',canvas.size);moved.alpha_composite(canvas,(round(dx*256/48),round(dy*256/48)));return moved
    def ease(value):
        x1,y1,x2,y2=MOTION['effects']['whip']['easing'];lo,hi=0.0,1.0
        for _ in range(24):
            t=(lo+hi)/2;x=3*(1-t)**2*t*x1+3*(1-t)*t*t*x2+t**3
            if x<value:lo=t
            else:hi=t
        return 3*(1-t)**2*t*y1+3*(1-t)*t*t*y2+t**3
    def whip_pose(time):
        whip=MOTION['effects']['whip'];progress=min(1,time/whip['durationMs'])
        for first,last in zip(whip['poses'],whip['poses'][1:]):
            if progress<=last['offset']:
                fraction=ease((progress-first['offset'])/(last['offset']-first['offset']))
                return [first[k]+(last[k]-first[k])*fraction for k in ['x','y','angle']]
        return [0,0,0]
    profile=MOTION['runners'][variant]
    for action in ['idle','typing','roaming','left','grabbed','ready','feeding','reaction']:
        source={'typing':'idle','left':'roaming','ready':'feeding','reaction':'idle'}.get(action,action)
        if action=='idle':
            sequence=MOTION['idle']['frames'];durations=[120 if frame==profile['blink'] else ms for frame,ms in zip(sequence,MOTION['idle']['durations'])]
        elif action in ['grabbed','feeding']:
            clip=profile.get(action,MOTION[action])
            sequence=clip['frames'];durations=clip['durations']
        elif action=='typing': sequence=MOTION['typing']['frames'];durations=MOTION['typing']['durations']
        elif action in ['roaming','left']:
            if profile.get('floating'):
                count=profile['floating']['periodMs']//40;sequence=[0]*count;durations=[40]*count
            elif profile.get('walking'):sequence=profile['walking']['frames'];durations=profile['walking']['durations']
            else:sequence=list(range(len(action_files(variant,'roaming'))));durations=[profile['walkMs']]*len(sequence)
        elif action=='ready':sequence=[0];durations=[500]
        else:
            whip=MOTION['effects']['whip'];times=list(range(0,whip['durationMs'],40))+[whip['durationMs'],whip['loopMs']]
            sequence=[0]*(len(times)-1);durations=[b-a for a,b in zip(times,times[1:])]
        frames=[]
        for index,frame in enumerate(sequence):
            flip=action in ['roaming','left'] and ((-1 if action=='left' else 1)!=profile['direction'])
            dx,dy,angle=whip_pose(times[index]) if action=='reaction' else (0,0,0)
            if action in ['roaming','left'] and profile.get('floating'):
                floating=profile['floating'];phase=2*math.pi*sum(durations[:index])/floating['periodMs']
                dy=-floating['bobPx']*math.sin(phase);angle=floating['tiltDeg']*math.sin(phase)*(-1 if flip else 1)
            if action=='typing':
                typing=MOTION['effects']['typing'];dy=-typing['liftPx'] if index%2==0 else 0;angle=(-typing['tiltDeg'] if index==0 else typing['tiltDeg'] if index==2 else 0)
            frames.append(pose(load(source,frame),dx,dy,flip,profile['heldScale'] if action=='grabbed' else 1,angle))
        exports(frames,durations,OUT/'rendered'/variant/action)
    if (OUT/'improved'/variant/'flying/00.png').exists():
        clip=MOTION['flying'];times=list(range(0,700,40));frames=[]
        for ms in times:
            time=ms%sum(clip['durations']);index=0
            for frame,delay in zip(clip['frames'],clip['durations']):
                if time<delay:index=frame;break
                time-=delay
            frames.append(pose(load('flying',index),angle=ms/700*360))
        exports(frames,[b-a for a,b in zip(times,times[1:]+[700])],OUT/'rendered'/variant/'flying')


def publish_flights(manifest, variant_filter=None):
    manifest['motion']=MOTION
    for item in manifest['variants']:
        variant=item['id']
        if variant_filter and variant!=variant_filter:continue
        files=['flight.png','flight-2.png','flight-3.png']
        paths=[NORMAL/variant/file for file in files]
        if not all(p.exists() for p in paths):raise ValueError('Missing flight poses: '+variant)
        frames=[Image.open(p).convert('RGBA') for p in paths]
        for side in ['original','improved']:exports(frames,[140]*3,OUT/side/variant/'flying')
        for field in ['actions','originalActions']:item[field]['flying']={'count':3,'durations':[140]*3}
        manifest['records']=[r for r in manifest['records'] if not (r['variant']==variant and r['file'] in files)]
        for path,file,frame in zip(paths,files,frames):
            manifest['records'].append({'variant':variant,'file':file,'sourceSha256':hashlib.sha256((RETOUCHED/variant/file).read_bytes()).hexdigest(),'outputSha256':hashlib.sha256(path.read_bytes()).hexdigest(),'retouched':True,'scale':1,'bounds':bounds(frame)})
        rendered_exports(variant)

def pack_review():
    with zipfile.ZipFile(OUT/'rundev-sprites-review.zip','w',zipfile.ZIP_DEFLATED) as archive:
        for folder in ['original','improved','rendered','audit','audit-v2','forge']:
            for p in (OUT/folder).rglob('*'):
                if p.is_file() and p.suffix!='.log': archive.write(p,p.relative_to(OUT))
        for file in ['manifest.json','index.html','preview.js','preview.css','effects.css']: archive.write(OUT/file,file)
        manifest=json.loads((OUT/'manifest.json').read_text(encoding='utf-8'))
        for item in manifest.get('skinConcepts',[]):archive.write(OUT/item['image'],item['image'])

def publish_skin_concepts(manifest):
    catalog=ROOT/'src/content/runner-skin-concepts.json'
    manifest['skinConcepts']=[]
    if not catalog.exists():return
    for item in json.loads(catalog.read_text(encoding='utf-8')):
        if item.get('status')=='not-selected':continue
        relative='concepts/'+item['runnerId']+'/'+item['skinId']+'/concept.png'
        dest=OUT/relative;dest.parent.mkdir(parents=True,exist_ok=True)
        shutil.copy2(ROOT/item['sourceFile'],dest)
        manifest['skinConcepts'].append({key:item[key] for key in ['runnerId','skinId','runnerName','name','description']}|{'image':relative,'motionVariant':item.get('motionVariant')})

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--refresh-motion',action='store_true')
    parser.add_argument('--variant',choices=list(NAMES)+list(TRIALS));parser.add_argument('--flight-only',action='store_true');args=parser.parse_args()
    if args.flight_only:
        manifest=json.loads((OUT/'manifest.json').read_text(encoding='utf-8'));publish_flights(manifest)
        (OUT/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf-8')
        for file in ['index.html','preview.js','preview.css','effects.css']:shutil.copy2(ROOT/'scripts/sprite-workbench'/file,OUT/file)
        pack_review();print('Published 33 flight poses; existing runtime pixels preserved');return
    if args.refresh_motion:
        manifest=json.loads((OUT/'manifest.json').read_text(encoding='utf-8'));manifest['motion']=MOTION
        publish_flights(manifest)
        publish_skin_concepts(manifest)
        (OUT/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf-8')
        for file in ['index.html','preview.js','preview.css','effects.css']:shutil.copy2(ROOT/'scripts/sprite-workbench'/file,OUT/file)
        pack_review();print('Refreshed motion exports and preview; source poses unchanged');return
    commit=subprocess.check_output(['git','-C',str(FORGE),'rev-parse','HEAD'],text=True).strip()
    if commit!='539cdd6646ffd77355a2a2c9ce2fe78326561489':
        raise ValueError('Forge revision changed; review the new version before running it')
    subprocess.run(['git','-C',str(FORGE),'diff','--quiet','HEAD','--','skills'],check=True)
    scratch=FORGE/'runs'/f'rundev-{time.time_ns()}'; scratch.mkdir(parents=True)
    OUT.mkdir(parents=True,exist_ok=True)
    (OUT/'audit').mkdir(exist_ok=True)
    manifest={'forgeCommit':subprocess.check_output(['git','-C',str(FORGE),'rev-parse','HEAD'],text=True).strip(),'method':'Host-image pose retouch, CPU alpha/speck cleanup, shared scale across each character, semantic panel registration; no video generation','motion':MOTION,'variants':[],'records':[],'previewRecords':[]}
    if args.variant:
        manifest=json.loads((OUT/'manifest.json').read_text(encoding='utf-8'))
        if manifest['forgeCommit']!=commit:raise ValueError('Existing preview uses a different Forge revision')
        manifest['motion']=MOTION
        for key in ['variants','records','previewRecords']:
            manifest[key]=[item for item in manifest.get(key,[]) if item.get('variant',item.get('id'))!=args.variant]
    for variant,name in {**NAMES,**TRIALS}.items():
        if args.variant and variant!=args.variant:continue
        source=MASTER/variant
        if not source.exists(): continue
        preview_only=variant in TRIALS
        base_dir=OUT/'trial-poses' if preview_only else NORMAL
        records=manifest['previewRecords'] if preview_only else manifest['records']
        original_source=MASTER/variant.split('/')[0] if preview_only or variant in ('coding-vtuber/santa','coding-chubby-cat/teddy-hoodie','coding-chubby-cat/cheese-cutlet','coding-cat/space-cat','coding-shrimp/crispy-shrimp') else source
        if variant=='coding-hacker/pool-party':original_source=NORMAL/'coding-hacker'
        item={'id':variant,'name':name,'new':variant=='coding-hacker','previewOnly':preview_only,'actions':{},'originalActions':{}}
        if variant=='coding-hacker/pool-party':item['originalApproved']=True
        paths={f:(RETOUCHED/variant/f if (RETOUCHED/variant/f).exists() else source/f) for action in ACTIONS for f in action_files(variant,action)}
        all_boxes=[Image.open(p).convert('RGBA').getchannel('A').getbbox() for p in paths.values()]
        global_scale=188/max(max(b[2]-b[0],b[3]-b[1]) for b in all_boxes)
        for action,(legacy_files,durations) in ACTIONS.items():
            files=action_files(variant,action)
            original_files=MOTION['runners']['coding-hacker']['walkFiles'] if variant=='coding-hacker/pool-party' and action=='roaming' else legacy_files
            originals=[Image.open(original_source/f).convert('RGBA') for f in original_files]
            images=[Image.open(paths[f]).convert('RGBA') for f in files]
            boxes=[im.getchannel('A').getbbox() for im in images]
            union=(min(b[0] for b in boxes),min(b[1] for b in boxes),max(b[2] for b in boxes),max(b[3] for b in boxes))
            scale=global_scale*ACTION_CAMERA_SCALE.get(variant,{}).get(action,1)
            neutral=images[0].getchannel('A').point(lambda x:255 if x>128 else 0).getbbox()
            anchor_x=round(128+((neutral[0]+neutral[2]-union[0]-union[2])/2)*scale)
            bottom=ACTION_CAMERA_BOTTOM.get(variant,{}).get(action,222)
            anchor_y=round(bottom-(union[3]-neutral[3])*scale)
            stage=scratch/variant/action
            run('generate2dsprite/scripts/scale_frames.py','--frames',*[paths[f] for f in files],'--scale-from',scale,'--resampler','lanczos','--anchor','bbox','--alpha-threshold','128','--canvas','256,256','--anchor-px',f'{anchor_x},{anchor_y}','--output-dir',stage)
            target=base_dir/variant; target.mkdir(parents=True,exist_ok=True)
            corrected=[]
            for f in files:
                produced=stage/'frames'/f
                shutil.copy2(produced,target/f)
                im=Image.open(produced).convert('RGBA'); box=bounds(im)
                if box[0]<8 or box[1]<8 or box[2]>248 or box[3]>248: raise ValueError(f'Unsafe frame boundary: {variant}/{f}: {box}')
                corrected.append(im)
                records.append({'variant':variant,'file':f,'sourceSha256':hashlib.sha256(paths[f].read_bytes()).hexdigest(),'retouched':paths[f]!=source/f,'outputSha256':hashlib.sha256(produced.read_bytes()).hexdigest(),'scale':scale,'bounds':box})
            original_duration=[260]*4 if variant.endswith('pool-party') and action=='roaming' else [190]*4 if variant=='coding-hacker' and action=='roaming' else durations
            if variant=='coding-hacker/pool-party' and action=='roaming':original_duration=[MOTION['runners']['coding-hacker']['walkMs']]*len(original_files)
            duration=[MOTION['runners'][variant]['walkMs']]*len(files) if action=='roaming' else [110]*len(files) if len(files)!=len(legacy_files) else durations
            if action=='roaming' and MOTION['runners'][variant].get('walking'):duration=MOTION['runners'][variant]['walking']['durations']
            exports(originals,original_duration,OUT/'original'/variant/action)
            exports(corrected,duration,OUT/'improved'/variant/action)
            audit=OUT/'forge'/variant/action; audit.mkdir(parents=True,exist_ok=True)
            shutil.copy2(stage/'scale-frames.json',audit/'scale-frames.json')
            item['actions'][action]={'count':len(files),'durations':duration}
            item['originalActions'][action]={'count':len(original_files),'durations':original_duration}
        clean_runtime(variant,{'records':records},base_dir)
        for action in ACTIONS:
            files=action_files(variant,action)
            cleaned=[Image.open(base_dir/variant/f).convert('RGBA') for f in files]
            exports(cleaned,item['actions'][action]['durations'],OUT/'improved'/variant/action)
        rendered_exports(variant)
        manifest['variants'].append(item)
    publish_flights(manifest,args.variant)
    manifest['variants'].sort(key=lambda item:list(NAMES|TRIALS).index(item['id']))
    publish_skin_concepts(manifest)
    (OUT/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf-8')
    for file in ['index.html','preview.js','preview.css','effects.css']:
        shutil.copy2(ROOT/'scripts/sprite-workbench'/file,OUT/file)
    # Reusable, labeled contact sheet for visual review.
    contact=Image.new('RGB',(6*160, len(manifest['variants'])*180),(28,28,32)); draw=ImageDraw.Draw(contact)
    for row,item in enumerate(manifest['variants']):
        draw.text((8,row*180+4),item['id'],fill='white')
        for col,action in enumerate(['idle','roaming','grabbed','feeding']):
            im=Image.open(OUT/'improved'/item['id']/action/'00.png').convert('RGBA'); im.thumbnail((150,150))
            contact.paste(im,(col*160,row*180+24),im)
    contact.save(OUT/'audit/normalized-contact.png')
    pack_review()
    print(f'Created {len(manifest["records"])} normalized frames, {len(manifest["variants"])} variants. Preview: {OUT}')

if __name__=='__main__': main()
