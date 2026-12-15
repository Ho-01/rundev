"""Verify exported art contracts, playback duration and stationary monitor pixels."""
import hashlib
import json
from pathlib import Path
import runpy
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'artifacts/sprite-workbench'
NORMAL=ROOT/'src/assets/runners/normalized'

def main():
    manifest=json.loads((OUT/'manifest.json').read_text(encoding='utf-8'))
    failures=[];pixel_frames=0;soft_frames=0;clips=[];panels=[];gait={}
    preview_ids={v['id'] for v in manifest['variants'] if v.get('previewOnly')}
    def variant_root(variant):return (OUT/'trial-poses' if variant in preview_ids else NORMAL)/variant
    for record in manifest['records']+manifest.get('previewRecords',[]):
        p=variant_root(record['variant'])/record['file'];im=Image.open(p).convert('RGBA');a=np.array(im)
        prefix=f"{record['variant']}/{record['file']}"
        if im.size!=(256,256): failures.append(prefix+': size')
        if hashlib.sha256(p.read_bytes()).hexdigest()!=record['outputSha256']:failures.append(prefix+': hash')
        box=im.getchannel('A').getbbox()
        if not box or min(box[0],box[1],256-box[2],256-box[3])<8:failures.append(prefix+': clipping/padding')
        if record['file'].startswith('flight'):
            yy,xx=np.where(a[:,:,3]>0)
            if len(xx) and np.max(np.hypot(xx-128,yy-128))>121:failures.append(prefix+': rotated clipping')
        if record['variant'].startswith('coding-chubby-cat'):soft_frames+=1;continue
        pixel_frames+=1
        if not set(np.unique(a[:,:,3])).issubset({0,255}):failures.append(prefix+': non-binary alpha')
        opaque=a[a[:,:,3]>0,:3]
        if len(np.unique(opaque,axis=0))>64:failures.append(prefix+': palette')
        if not (np.array_equal(a[::2,::2],a[1::2,::2]) and np.array_equal(a[::2,::2],a[::2,1::2]) and np.array_equal(a[::2,::2],a[1::2,1::2])):failures.append(prefix+': grid')
        labels,n=ndi.label(a[:,:,3]>0,np.ones((3,3)));sizes=np.bincount(labels.ravel())[1:]
        if np.any(sizes<=4):failures.append(prefix+': isolated pixel cluster')
    for variant in manifest['variants']:
        for action in ['idle','typing','roaming','left','grabbed','ready','feeding','reaction','flying']:
            dest=OUT/'rendered'/variant['id']/action
            data=json.loads((dest/'animation.json').read_text());gif=Image.open(dest/'animation.gif')
            duration=0
            for index in range(gif.n_frames):gif.seek(index);duration+=gif.info.get('duration',0)
            expected=sum(data['durationsMs']);sheet=Image.open(dest/'sheet.png')
            if sheet.size!=(512*len(data['frames']),512):failures.append(str(dest)+': atlas')
            if duration!=expected:failures.append(str(dest)+': GIF duration')
            if gif.info.get('loop')!=0:failures.append(str(dest)+': loop')
            clips.append({'variant':variant['id'],'action':action,'encodedFrames':gif.n_frames,'durationMs':duration})
    panel_box=runpy.run_path(str(ROOT/'scripts/prepare-runner-retouches.py'))['panel_box']
    for variant in manifest['variants']:
        if variant['id'].startswith('coding-chubby-cat'):continue
        files=manifest['motion']['runners'][variant['id']].get('feedFiles',['feed-ready.png','feed-bite.png','feed-chew.png','feed-swallow.png'])
        frames=[Image.open(variant_root(variant['id'])/f).convert('RGBA') for f in files]
        left,top,right,bottom=panel_box(frames[0],warm=variant['id']=='coding-hacker/pool-party');inset_x=max(2,(right-left)//4);inset_y=max(2,(bottom-top)//4)
        region=(left+inset_x,top+inset_y,right-inset_x,bottom-inset_y)
        base=np.array(frames[0].crop(region));changed=[int(np.any(np.array(frame.crop(region))!=base,axis=2).sum()) for frame in frames]
        panels.append({'variant':variant['id'],'stationaryCore':region,'changedPixels':changed})
        if any(changed):failures.append(variant['id']+': monitor pixels move')
    if len(manifest['variants'])-len(preview_ids)!=12 or len(manifest['records'])!=228:failures.append('roster/frame count')
    if any(v['id']=='coding-fish' for v in manifest['variants']):failures.append('removed fish remains')
    if 'coding-vtuber/santa' in preview_ids:failures.append('Santa was not promoted to runtime')
    pool='coding-hacker/pool-party'
    if any(item['id']==pool for item in manifest['variants']):
        records=[record for record in manifest['records'] if record['variant']==pool]
        if len(records)!=22:failures.append(pool+': full skin does not contain 22 poses')
        if pool in preview_ids:failures.append(pool+': approved skin not in runtime')
        files=manifest['motion']['runners'][pool]['walkFiles']
        frames=[Image.open(variant_root(pool)/file).convert('RGBA') for file in files]
        if len({frame.tobytes() for frame in frames})!=8:failures.append(pool+': repeated walk phase')
        hair_box=runpy.run_path(str(ROOT/'scripts/prepare-runner-retouches.py'))['hair_box']
        centers=[(box[0]+box[2])/2 for box in [hair_box(frame,pool) for frame in frames]]
        if max(centers)-min(centers)>3:failures.append(pool+': walk head center shifts')
        held=[Image.open(variant_root(pool)/file).convert('RGBA') for file in ['grabbed.png','grabbed-2.png','grabbed-3.png']]
        heads=[hair_box(frame,pool) for frame in held]
        if max(box[2]-box[0] for box in heads)-min(box[2]-box[0] for box in heads)>4:failures.append(pool+': held head size changes')
        heights=[frame.getchannel('A').getbbox()[3]-frame.getchannel('A').getbbox()[1] for frame in held]
        if max(heights)-min(heights)>8:failures.append(pool+': held body height changes')
    trial_motion={}
    for variant in ['coding-cat/space-cat','coding-shrimp/crispy-shrimp']:
        if not any(item['id']==variant for item in manifest['variants']):continue
        records=[r for r in manifest['records'] if r['variant']==variant]
        if len(records)!=18:failures.append(variant+': incomplete preview poses')
        if variant in preview_ids:failures.append(variant+': approved skin missing from runtime')
        centers=[]
        for file in ['roam.png','roam-02.png','roam-03.png','roam-04.png']:
            im=Image.open(variant_root(variant)/file).convert('RGBA');box=im.getchannel('A').getbbox()
            head=im.getchannel('A').crop((0,box[1],256,round(box[1]+(box[3]-box[1])*.5))).getbbox();centers.append((head[0]+head[2])/2)
        if max(centers)-min(centers)>4:failures.append(variant+': walk head root drifts')
        floating=manifest['motion']['runners'][variant].get('floating')
        if floating:
            poses=[(variant_root(variant)/file).read_bytes() for file in ['roam.png','roam-02.png','roam-03.png','roam-04.png']]
            if len(set(poses))!=1:failures.append(variant+': floating limbs cycle instead of staying relaxed')
            widths=[];tops=[]
            for file in ['grabbed.png','grabbed-2.png','grabbed-3.png']:
                im=Image.open(variant_root(variant)/file).convert('RGBA');box=im.getchannel('A').getbbox();head=im.getchannel('A').crop((0,box[1],256,round(box[1]+(box[3]-box[1])*.5))).getbbox()
                widths.append(head[2]-head[0]);tops.append(box[1])
            if max(widths)-min(widths)>4 or max(tops)-min(tops)>2:failures.append(variant+': held head size or origin changes')
        tears=[]
        if variant=='coding-shrimp/crispy-shrimp':
            for record in records:
                a=np.array(Image.open(variant_root(variant)/record['file']).convert('RGBA')).astype(int);r,g,b=[a[:,:,i] for i in range(3)]
                count=int(((a[:,:,3]>0)&(g-r>15)&(b-r>20)).sum());tears.append(count)
                if count<4:failures.append(variant+'/'+record['file']+': teary eye lost')
        trial_motion[variant]={'headCentersX':centers,'tearyPixels':tears}
    for variant in ['coding-hacker','coding-vtuber/santa']:
        if not any(v['id']==variant for v in manifest['variants']):continue
        files=['grabbed.png','grabbed-2.png','grabbed-3.png']
        frames=[Image.open(variant_root(variant)/f).convert('RGBA') for f in files]
        heights=[f.getchannel('A').getbbox()[3]-f.getchannel('A').getbbox()[1] for f in frames]
        if max(heights)-min(heights)>6:failures.append(variant+': held body height changes excessively')
    if any(v['id']=='coding-vtuber/santa' for v in manifest['variants']):
        centers=[]
        for file in ['roam.png','roam-02.png','roam-03.png','roam-04.png']:
            frame=Image.open(variant_root('coding-vtuber/santa')/file).convert('RGBA');box=frame.getchannel('A').getbbox()
            head=frame.getchannel('A').crop((0,box[1],256,round(box[1]+(box[3]-box[1])*.58))).getbbox();centers.append((head[0]+head[2])/2)
        if max(centers)-min(centers)>2:failures.append('Santa walking root drifts between frames')
    if (NORMAL/'coding-hacker/feed-rest.png').read_bytes()!=(NORMAL/'coding-hacker/01.png').read_bytes():failures.append('hacker feeding return differs from idle')
    walk=[(NORMAL/'coding-hacker'/f).read_bytes() for f in manifest['motion']['runners']['coding-hacker']['walkFiles']]
    if len(set(walk))!=8:failures.append('duplicate hacker walk pose')
    contacts=[]
    for file in manifest['motion']['runners']['coding-hacker']['walkFiles']:
        im=Image.open(NORMAL/'coding-hacker'/file).convert('RGBA');a=np.array(im).astype(int);r,g,b=[a[:,:,i] for i in range(3)];y=np.indices(a.shape[:2])[0]
        mask=(a[:,:,3]>128)&(g-r>35)&(b-r>35)&(y>=im.getchannel('A').getbbox()[3]-32)
        labels,n=ndi.label(mask,np.ones((3,3)));feet=[]
        for label in range(1,n+1):
            yy,xx=np.where(labels==label)
            if len(xx)>6:feet.append(((xx.min()+xx.max())/2,int(yy.max()+1)))
        if not feet:failures.append('hacker foot contact not found: '+file);continue
        contacts.append(max(feet,key=lambda foot:foot[1]))
    if len(contacts)==8:
        for start in [0,4]:
            if any(contacts[i+1][0]-contacts[i][0]<=1 for i in range(start,start+3)):failures.append('hacker planted foot does not progress through stance')
        measured=((contacts[3][0]-contacts[0][0])+(contacts[7][0]-contacts[4][0]))/6*8
        stride=manifest['motion']['runners']['coding-hacker']['walkStridePx']
        if abs(measured-stride)>max(8,stride*.12):failures.append('hacker travel stride mismatches foot contact')
        if max(p[1] for p in contacts)-min(p[1] for p in contacts)>3:failures.append('hacker stance foot leaves the ground')
        gait={'stanceFootCenters':contacts,'measuredStridePx':measured,'configuredStridePx':stride}
    # Seated pool poses must not shrink versus the base outfit in shared views.
    for file in ['01.png','02.png','03.png','04.png','feed-ready.png','feed-bite.png','feed-chew.png','feed-swallow.png']:
        base=Image.open(NORMAL/'coding-vtuber'/file).getchannel('A').getbbox()
        pool=Image.open(NORMAL/'coding-vtuber/pool-party'/file).getchannel('A').getbbox()
        ratio=(pool[3]-pool[1])/(base[3]-base[1])
        if not .93 <= ratio <= 1.10:failures.append('pool vtuber seated camera size differs from base: '+file)
    # Compare displayed size, including each outfit's held-mode multiplier.
    for action,file in [('idle','01.png'),('feeding','feed-ready.png'),('roaming','roam.png'),('grabbed','grabbed.png')]:
        base=Image.open(NORMAL/'coding-shrimp'/file).getchannel('A').getbbox()
        crispy=Image.open(NORMAL/'coding-shrimp/crispy-shrimp'/file).getchannel('A').getbbox()
        base_scale=manifest['motion']['runners']['coding-shrimp']['heldScale'] if action=='grabbed' else 1
        crispy_scale=manifest['motion']['runners']['coding-shrimp/crispy-shrimp']['heldScale'] if action=='grabbed' else 1
        ratio=(crispy[3]-crispy[1])*crispy_scale/((base[3]-base[1])*base_scale)
        if not .90 <= ratio <= 1.12:failures.append('crispy shrimp displayed size differs from base: '+action)
        if action=='idle' and abs((crispy[1]+crispy[3]-base[1]-base[3])/2)>4:failures.append('crispy shrimp seated camera vertical alignment')
    for p in [OUT/'index.html',OUT/'preview.js',OUT/'manifest.json']:
        if 'forge bot' in p.read_text(encoding='utf-8').lower():failures.append('removed bot remains: '+p.name)
    report={'status':'pass' if not failures else 'fail','runtimeFrames':len(manifest['records']),'previewFrames':len(manifest.get('previewRecords',[])),'pixelFrames':pixel_frames,'softFrames':soft_frames,'variants':len(manifest['variants']),'renderedClips':clips,'stationaryPanels':panels,'hackerGait':gait,'trialMotion':trial_motion,'failures':failures}
    (OUT/'audit-v2/verification.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps({'status':report['status'],'frames':len(manifest['records']),'clips':len(clips),'panels':panels,'failures':failures},ensure_ascii=False))
    if failures:raise SystemExit(1)

if __name__=='__main__':main()
