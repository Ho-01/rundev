"""Import reviewed host-image artwork; CPU cleanup and semantic panel registration."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

ROOT=Path(__file__).resolve().parents[1]
MASTER=ROOT/'src/assets/runners/master'
RETOUCHED=ROOT/'src/assets/runners/retouched'
SOURCES=ROOT/'src/assets/runners/retouch-sources'
ROWS=[['01.png','02.png','03.png','04.png'],['roam.png','roam-02.png','roam-03.png','roam-04.png'],['grabbed.png','grabbed-2.png','grabbed-3.png'],['feed-ready.png','feed-bite.png','feed-chew.png','feed-swallow.png']]

def clean(image, soft=False):
    a=np.array(image.convert('RGBA'))
    threshold=12 if soft else 128
    labels,count=ndi.label(a[:,:,3]>=threshold,np.ones((3,3)))
    sizes=np.bincount(labels.ravel())
    remove=np.isin(labels,np.where(sizes<=3)[0]); remove[labels==0]=False
    a[remove,3]=0
    a[a[:,:,3]<threshold,3]=0
    if not soft: a[:,:,3]=np.where(a[:,:,3]>=128,255,0)
    a[a[:,:,3]==0,:3]=0
    return Image.fromarray(a)

def panel_box(image, minimum=38, warm=False):
    a=np.array(image).astype(np.int16); rgb=a[:,:,:3]
    color=(rgb.max(2)-rgb.min(2)<75)&(rgb.min(2)>130)&(rgb[:,:,1]-rgb[:,:,2]<45) if warm else (rgb.max(2)-rgb.min(2)<22)&(rgb.max(2)>minimum)&(rgb.max(2)<225)
    mask=(a[:,:,3]>128)&color
    box=image.getchannel('A').getbbox(); y,x=np.indices(mask.shape)
    mask &= (x<box[0]+(box[2]-box[0])*.52)&(y>box[1]+(box[3]-box[1])*.43)
    labels,n=ndi.label(mask,np.ones((3,3)));counts=np.bincount(labels.ravel());counts[0]=0
    if counts.max()<15: raise ValueError('No stable laptop panel found')
    yy,xx=np.where(labels==counts.argmax()); return (int(xx.min()),int(yy.min()),int(xx.max()+1),int(yy.max()+1))

def hair_box(image, variant):
    a=np.array(image).astype(np.int16);r,g,b=[a[:,:,i] for i in range(3)]
    color=((b-r>25)&(b-g>10)&(b>65)) if variant.startswith('coding-hacker') else ((r-g>35)&(b-g>8)&(r-b>8))
    box=image.getchannel('A').getbbox(); y=np.indices(color.shape)[0]
    color &= (a[:,:,3]>128)&(y<box[1]+(box[3]-box[1])*.67)
    yy,xx=np.where(color);return (int(xx.min()),int(yy.min()),int(xx.max()+1),int(yy.max()+1))

def match_head_camera(frames, reference, variant):
    ref=hair_box(reference,variant);current=hair_box(frames[0],variant)
    factor=(ref[2]-ref[0])/(current[2]-current[0]);matched=[]
    size=round(256*factor)
    for frame in frames:
        staged=Image.new('RGBA',(256,256));staged.alpha_composite(frame.resize((size,size),Image.Resampling.LANCZOS),((256-size)//2,(256-size)//2));matched.append(clean(staged))
    current=hair_box(matched[0],variant);dx=round((ref[0]+ref[2]-current[0]-current[2])/2);dy=ref[3]-current[3]
    result=[]
    for frame in matched:
        corrected=Image.new('RGBA',(256,256));corrected.alpha_composite(frame,(dx,dy));result.append(corrected)
    return result,{'scale':factor,'shift':[dx,dy],'reference':'idle hair width and lower edge; one transform for the whole action'}

def stabilize_panels(frames, minimum=38, warm=False):
    boxes=[panel_box(im,minimum,warm) for im in frames]; first=boxes[0]; aligned=[]; shifts=[]
    for im,box in zip(frames,boxes):
        dx=round((first[0]+first[2]-box[0]-box[2])/2);dy=first[3]-box[3]
        corrected=Image.new('RGBA',im.size);corrected.alpha_composite(im,(dx,dy));aligned.append(corrected);shifts.append([dx,dy])
    # The monitor is stationary scenery; preserve its exact visible pixels.
    region=(max(0,first[0]-1),max(0,first[1]-1),min(256,first[2]+1),min(256,first[3]+1))
    panel=aligned[0].crop(region)
    for im in aligned: im.paste(panel,region)
    return aligned,{'panelBox':region,'rigidShifts':shifts,'panelIdentical':True}

def import_flight(job):
    variant=job['variant'];image=Image.open(job['path']).convert('RGBA');soft=variant.startswith('coding-chubby-cat')
    raw=[clean(image.crop((round(i*image.width/3),0,round((i+1)*image.width/3),image.height)),soft) for i in range(3)]
    boxes=[frame.getchannel('A').getbbox() for frame in raw]
    if any(box is None for box in boxes):raise ValueError('Empty flight cell: '+variant)
    reference_path=Path(job['referenceFile']) if job.get('referenceFile') else ROOT/'src/assets/runners/normalized'/variant/'roam.png'
    reference=Image.open(reference_path).convert('RGBA').getchannel('A').getbbox()
    span=min(160,round(max(reference[2]-reference[0],reference[3]-reference[1])*.86))
    scale=span/max(max(b[2]-b[0],b[3]-b[1]) for b in boxes)
    palette=None
    if not soft:
        samples=[]
        for path in (ROOT/'src/assets/runners/normalized'/variant).glob('*.png'):
            if path.name.startswith('flight'):continue
            im=Image.open(path).convert('RGBA');a=np.array(im);samples.extend(a[a[:,:,3]>128,:3].tolist())
        rgb=Image.fromarray(np.array(samples,dtype=np.uint8).reshape(1,-1,3));palette=rgb.quantize(colors=64,dither=Image.Dither.NONE)
    output=RETOUCHED/variant;output.mkdir(parents=True,exist_ok=True);normal=ROOT/'src/assets/runners/normalized'/variant;normal.mkdir(parents=True,exist_ok=True);records=[]
    for index,(frame,box) in enumerate(zip(raw,boxes)):
        resized=frame.crop(box).resize((max(1,round((box[2]-box[0])*scale)),max(1,round((box[3]-box[1])*scale))),Image.Resampling.LANCZOS)
        target=Image.new('RGBA',(256,256));target.alpha_composite(resized,((256-resized.width)//2,(256-resized.height)//2))
        if not soft:
            small=target.resize((128,128),Image.Resampling.BOX);a=np.array(small);mask=a[:,:,3]>=128
            labels,_=ndi.label(mask,np.ones((3,3)));sizes=np.bincount(labels.ravel());sizes[0]=99999;mask[np.isin(labels,np.where(sizes<=1)[0])]=False
            quant=small.convert('RGB').quantize(palette=palette,dither=Image.Dither.NONE).convert('RGBA');quant.putalpha(Image.fromarray(np.where(mask,255,0).astype(np.uint8)));target=quant.resize((256,256),Image.Resampling.NEAREST)
        pixels=np.array(target);pixels[pixels[:,:,3]==0,:3]=0;target=Image.fromarray(pixels)
        y,x=np.where(pixels[:,:,3]>32)
        if np.max(np.hypot(x-127.5,y-127.5))>120:raise ValueError('Flight rotation clips: '+variant)
        file='flight.png' if index==0 else f'flight-{index+1}.png';target.save(output/file);target.save(normal/file)
        records.append({'file':file,'outputSha256':hashlib.sha256((normal/file).read_bytes()).hexdigest(),'bounds':target.getchannel('A').getbbox()})
    source_name=variant.replace('/','--')+'-flight3.png'
    if Path(job['path']).resolve() != (SOURCES/source_name).resolve():shutil.copy2(job['path'],SOURCES/source_name)
    return {'variant':variant,'kind':'flight3','sourceFile':source_name,'hostImageSha256':hashlib.sha256(Path(job['path']).read_bytes()).hexdigest(),'sourceSize':list(image.size),'scale':scale,'center':[128,128],'rotationRadiusMax':120,'panels':[],'frames':records,'prompt':job['prompt'],'route':'host_image','paidApiRoute':False,'method':'shared scale; centered cells; approved existing palette; CPU pixel normalization only'}

def import_art(job):
    if job['kind']=='flight3':return import_flight(job)
    if job['kind']=='float-held4':return import_float_held(job)
    if job['kind']=='held3':return import_held_poses(job)
    if job['kind']=='align-walk':return align_walk(job)
    if job['kind'] in ('walk4','walk8','feeding8'): return import_motion_art(job)
    if job['kind'] not in ('atlas','idle','feeding'):raise ValueError('Unsupported or superseded retouch kind: '+job['kind'])
    image=Image.open(job['path']).convert('RGBA');variant=job['variant'];kind=job['kind']; soft=variant.startswith('coding-chubby-cat')
    if job.get('alphaThreshold'):
        a=np.array(image);a[a[:,:,3]<job['alphaThreshold']]=0;image=Image.fromarray(a)
    rows=4 if kind=='atlas' else 1
    raw=[]
    row_edges=job.get('rowEdges',[round(r*image.height/rows) for r in range(rows+1)])
    if len(row_edges)!=rows+1 or row_edges[0]!=0 or row_edges[-1]!=image.height or any(a>=b for a,b in zip(row_edges,row_edges[1:])):
        raise ValueError('Invalid reviewed row boundaries')
    for r in range(rows):
        row=[]
        for c in range(3 if rows==4 and r==2 else 4):
            box=(round(c*image.width/4),row_edges[r],round((c+1)*image.width/4),row_edges[r+1])
            row.append(clean(image.crop(box),soft))
        raw.append(row)
    output=MASTER/variant if job.get('new') else RETOUCHED/variant
    output.mkdir(parents=True,exist_ok=True)
    all_frames=[im for row in raw for im in row]
    if kind=='atlas':
        # One shared sheet-to-cell scale, retaining pose proportions across actions.
        factor=256/(image.width/4)*job.get('sheetScale',1)
        def fit(im):
            target=Image.new('RGBA',(256,256)); resized=im.resize((round(im.width*factor),round(im.height*factor)),Image.Resampling.LANCZOS)
            pad=round((256-image.width/4*factor)/2)
            target.alpha_composite(resized,(pad,pad));return clean(target,soft)
    else:
        boxes=[im.getchannel('A').getbbox() for im in all_frames]
        union=(min(b[0] for b in boxes),min(b[1] for b in boxes),max(b[2] for b in boxes),max(b[3] for b in boxes))
        reference=Image.open(MASTER/variant/'01.png').convert('RGBA').getchannel('A').point(lambda x:255 if x>32 else 0).getbbox()
        # Fix one shared camera transform using the source idle footprint.
        factor=min((reference[2]-reference[0])/(union[2]-union[0]),((reference[3]-reference[1])*1.2)/(union[3]-union[1]))
        width=round((union[2]-union[0])*factor);height=round((union[3]-union[1])*factor)
        def fit(im):
            resized=im.crop(union).resize((width,height),Image.Resampling.LANCZOS)
            target=Image.new('RGBA',(256,256));target.alpha_composite(resized,((256-width)//2,reference[3]-height));return clean(target,soft)
    review={'variant':variant,'kind':kind,'hostImageSha256':hashlib.sha256(Path(job['path']).read_bytes()).hexdigest(),'sourceSize':list(image.size),'scale':factor,'panels':[],'importOptions':{key:job[key] for key in ['alphaThreshold','feedingHasLaptop','seatedCamera','rowEdges','rootLockRows','sheetScale','laptopMinValue','laptopWarm'] if key in job}}
    idle_reference=None
    for row_index,row in enumerate(raw):
        files=ROWS[row_index] if kind=='atlas' else ROWS[0 if kind=='idle' else 3]
        frames=[fit(im) for im in row]
        if row_index in job.get('rootLockRows',[]):
            shifts=[];locked=[]
            for frame in frames:
                box=frame.getchannel('A').getbbox();head=frame.getchannel('A').crop((0,box[1],256,round(box[1]+(box[3]-box[1])*.5))).getbbox()
                dx=round(128-(head[0]+head[2])/2)
                canvas=Image.new('RGBA',frame.size);canvas.alpha_composite(frame,(dx,0));locked.append(canvas);shifts.append([dx,0])
            frames=locked;review.setdefault('rootLocks',[]).append({'row':row_index,'reference':'upper-body silhouette center, x only; no per-frame scaling','shifts':shifts})
        if variant=='coding-vtuber/pool-party' and row_index==1:
            # Glide on a rigid board instead of flipping its angle every frame.
            # Rebuild a small balance loop from the neutral pose, anchored at ankles.
            neutral=np.array(frames[0]);frames=[]
            for lean in [0,2,0,-2]:
                posed=neutral.copy()
                for y in range(188):
                    shift=round(lean*(188-y)/188)
                    posed[y]=0
                    if shift>=0: posed[y,shift:]=neutral[y,:256-shift]
                    else: posed[y,:256+shift]=neutral[y,-shift:]
                frames.append(Image.fromarray(posed))
            review['glideRepair']='Rigid board/feet, canonical-pose balance loop, 0/+2/0/-2 source pixels; no video generation'
        if (kind in ('idle','feeding')) or (kind=='atlas' and (row_index==0 or (row_index==3 and job.get('feedingHasLaptop',True)))):
            frames,record=stabilize_panels(frames,job.get('laptopMinValue',38),job.get('laptopWarm',False));review['panels'].append(record)
        if kind=='atlas' and row_index==0: idle_reference=frames[0]
        if kind=='atlas' and row_index==3 and job.get('feedingHasLaptop',True):
            if job.get('seatedCamera')=='laptop':
                first=panel_box(frames[0],job.get('laptopMinValue',38),job.get('laptopWarm',False));target=panel_box(idle_reference,job.get('laptopMinValue',38),job.get('laptopWarm',False))
                shift=(round((target[0]+target[2]-first[0]-first[2])/2),target[3]-first[3])
                region=(max(0,target[0]-1),max(0,target[1]-1),min(256,target[2]+1),min(256,target[3]+1))
                matched=[]
                for frame in frames:
                    canvas=Image.new('RGBA',frame.size);canvas.alpha_composite(frame,shift);canvas.paste(idle_reference.crop(region),region);matched.append(canvas)
                frames=matched;review['seatedCamera']={'shift':shift,'reference':'idle laptop origin and rigid panel; no head-color inference'}
            else:
                frames,review['seatedCamera']=match_head_camera(frames,idle_reference,variant)
        if kind=='feeding' and variant=='coding-vtuber':
            frames,review['seatedCamera']=match_head_camera(frames,Image.open(MASTER/variant/'01.png').convert('RGBA'),variant)
        for file,im in zip(files,frames): im.save(output/file)
    source_name=variant.replace('/','--')+'-'+kind+'.png';shutil.copy2(job['path'],SOURCES/source_name)
    review['sourceFile']=source_name;review['prompt']=job['prompt'];review['route']='host_image';review['paidApiRoute']=False
    return review

def import_motion_art(job):
    """Import reviewed poses using a shared camera, never per-pose scaling."""
    image=Image.open(job['path']).convert('RGBA');variant=job['variant'];kind=job['kind']
    motion=json.loads((ROOT/'src/content/runner-motion.json').read_text(encoding='utf-8'))['runners'].get(variant,job.get('motionProfile'))
    if motion is None:raise ValueError('Missing motion profile for '+variant)
    walking=kind in ('walk4','walk8');rows=1 if kind=='walk4' else 2
    files=motion.get('walkFiles',ROWS[1]) if walking else motion['feedFiles']
    reference_path=Path(job['referenceFile']) if job.get('referenceFile') else (MASTER if kind=='walk4' else RETOUCHED)/variant/('roam.png' if walking else '01.png')
    reference=Image.open(reference_path).convert('RGBA')
    if kind=='walk8' and not job.get('referenceFile'):
        atlas=Image.open(SOURCES/(variant.replace('/','--')+'-atlas.png')).convert('RGBA')
        reference=clean(atlas.crop((0,round(atlas.height/4),round(atlas.width/4),round(atlas.height/2))).resize((256,256),Image.Resampling.LANCZOS))
    frames=[clean(image.crop((round(c*image.width/4),round(r*image.height/rows),round((c+1)*image.width/4),round((r+1)*image.height/rows)))) for r in range(rows) for c in range(4)]
    raw_frames=frames[:]
    ref=hair_box(reference,variant);current=hair_box(frames[0],variant)
    scale=(ref[2]-ref[0])/(current[2]-current[0]);staged=[]
    for frame in frames:
        resized=frame.resize((round(frame.width*scale),round(frame.height*scale)),Image.Resampling.LANCZOS)
        canvas=Image.new('RGBA',(256,256));canvas.alpha_composite(resized,(0,0));staged.append(clean(canvas))
    head=hair_box(staged[0],variant);dx=round((ref[0]+ref[2]-head[0]-head[2])/2);dy=ref[3]-head[3]
    frames=[]
    for frame in staged:
        canvas=Image.new('RGBA',(256,256));canvas.alpha_composite(frame,(dx,dy));frames.append(canvas)
    if walking:
        # The entire gait shares a camera based on the full body, including shoes.
        # Hair segmentation can include blue trousers; it must not set foot framing.
        raw=raw_frames
        boxes=[frame.getchannel('A').getbbox() for frame in raw]
        union=(min(b[0] for b in boxes),min(b[1] for b in boxes),max(b[2] for b in boxes),max(b[3] for b in boxes))
        footprint=reference.getchannel('A').getbbox();scale=(footprint[3]-footprint[1])/(union[3]-union[1])
        size=(round((union[2]-union[0])*scale),round((union[3]-union[1])*scale))
        dx=round((footprint[0]+footprint[2]-size[0])/2);dy=footprint[3]-size[1];frames=[]
        for frame in raw:
            canvas=Image.new('RGBA',(256,256));canvas.alpha_composite(frame.crop(union).resize(size,Image.Resampling.LANCZOS),(dx,dy));frames.append(clean(canvas))
    panels=[]
    if kind=='feeding8':
        frames,panel=stabilize_panels(frames);panels.append(panel)
        # Reuse the idle monitor so the scenery never jumps on entry/return.
        first=panel_box(frames[0]);target=panel_box(reference)
        shift=(round((target[0]+target[2]-first[0]-first[2])/2),target[3]-first[3])
        region=(target[0]-2,target[1]-2,target[2]+2,target[3]+2)
        aligned=[]
        for frame in frames:
            canvas=Image.new('RGBA',(256,256));canvas.alpha_composite(frame,shift);canvas.paste(reference.crop(region),region);aligned.append(canvas)
        frames=aligned;frames[-1]=reference.copy()
    shifts=[]
    if job.get('lockHeadX'):
        origin=hair_box(frames[0],variant)
        for index,frame in enumerate(frames):
            head=hair_box(frame,variant);shift=round((origin[0]+origin[2]-head[0]-head[2])/2);aligned=Image.new('RGBA',frame.size);aligned.alpha_composite(frame,(shift,0));frames[index]=aligned;shifts.append(shift)
    (RETOUCHED/variant).mkdir(parents=True,exist_ok=True)
    for file,frame in zip(files,frames):frame.save(RETOUCHED/variant/file)
    source_name=variant.replace('/','--')+'-'+kind+'.png';shutil.copy2(job['path'],SOURCES/source_name)
    return {'variant':variant,'kind':kind,'sourceFile':source_name,'hostImageSha256':hashlib.sha256(Path(job['path']).read_bytes()).hexdigest(),'sourceSize':list(image.size),'scale':scale,'shift':[dx,dy],'headShiftsX':shifts,'panels':panels,'prompt':job['prompt'],'route':'host_image','paidApiRoute':False,'referenceFile':job.get('referenceFile'),'motionProfile':job.get('motionProfile')}

def head_origin(frame):
    box=frame.getchannel('A').getbbox()
    region=(0,box[1],256,round(box[1]+(box[3]-box[1])*.58))
    head=frame.getchannel('A').crop(region).getbbox()
    return ((head[0]+head[2])/2,box[1])

def align_walk(job):
    variant=job['variant'];frames=[Image.open(MASTER/variant/f).convert('RGBA') for f in ROWS[1]]
    origin=head_origin(frames[0]);shifts=[];output=RETOUCHED/variant;output.mkdir(parents=True,exist_ok=True)
    for file,frame in zip(ROWS[1],frames):
        dx=round(origin[0]-head_origin(frame)[0]);aligned=Image.new('RGBA',(256,256));aligned.alpha_composite(frame,(dx,0));aligned.save(output/file);shifts.append([dx,0])
    return {'variant':variant,'kind':'align-walk','sourceFile':variant.replace('/','--')+'-atlas.png','panels':[],'route':'offline_translation','paidApiRoute':False,'prompt':job['prompt'],'root':'upper head silhouette, independent of foot extension','shifts':shifts,'sourcePixelChanges':False}

def import_held_poses(job):
    variant=job['variant'];image=Image.open(job['path']).convert('RGBA')
    raw=[clean(image.crop((round(i*image.width/3),0,round((i+1)*image.width/3),image.height))) for i in range(3)]
    # A single subject per cell: exclude detached generation residue before fitting.
    for index,frame in enumerate(raw):
        a=np.array(frame);labels,_=ndi.label(a[:,:,3]>0,np.ones((3,3)));sizes=np.bincount(labels.ravel());sizes[0]=0
        a[labels!=sizes.argmax()]=0;raw[index]=Image.fromarray(a)
    boxes=[frame.getchannel('A').getbbox() for frame in raw];union=(min(b[0] for b in boxes),min(b[1] for b in boxes),max(b[2] for b in boxes),max(b[3] for b in boxes))
    reference=Image.open(MASTER/'coding-vtuber/grabbed.png').convert('RGBA').getchannel('A').getbbox()
    scale=min((reference[3]-reference[1])/(union[3]-union[1]),1.12*(reference[2]-reference[0])/(union[2]-union[0]))
    size=(round((union[2]-union[0])*scale),round((union[3]-union[1])*scale));frames=[]
    for frame in raw:
        canvas=Image.new('RGBA',(256,256));canvas.alpha_composite(frame.crop(union).resize(size,Image.Resampling.LANCZOS),((256-size[0])//2,reference[3]-size[1]));frames.append(clean(canvas))
    origin=head_origin(frames[0]);output=RETOUCHED/variant;output.mkdir(parents=True,exist_ok=True);shifts=[]
    for file,frame in zip(ROWS[2],frames):
        current=head_origin(frame);shift=(round(origin[0]-current[0]),origin[1]-current[1]);aligned=Image.new('RGBA',(256,256));aligned.alpha_composite(frame,shift);aligned.save(output/file);shifts.append(shift)
    source_name=variant.replace('/','--')+'-held3.png';shutil.copy2(job['path'],SOURCES/source_name)
    return {'variant':variant,'kind':'held3','sourceFile':source_name,'hostImageSha256':hashlib.sha256(Path(job['path']).read_bytes()).hexdigest(),'scale':scale,'panels':[],'prompt':job['prompt'],'route':'host_image','paidApiRoute':False,'reference':'basic pink vtuber three held poses; one shared scale, head-origin translation only','shifts':shifts}

def import_float_held(job):
    """One floating pose and three held poses, shared scale and rigid head registration."""
    variant=job['variant'];image=Image.open(job['path']).convert('RGBA')
    raw=[clean(image.crop((round(i*image.width/4),0,round((i+1)*image.width/4),image.height))) for i in range(4)]
    boxes=[frame.getchannel('A').getbbox() for frame in raw]
    scale=min(188/max(b[3]-b[1] for b in boxes),208/max(b[2]-b[0] for b in boxes))
    frames=[]
    for frame,box in zip(raw,boxes):
        # A shared size for all poses; only translation registers each cell.
        size=(round(frame.width*scale),round(frame.height*scale));resized=frame.resize(size,Image.Resampling.LANCZOS)
        target=Image.new('RGBA',(256,256));target.alpha_composite(resized,(round(128-(box[0]+box[2])/2*scale),round(222-box[3]*scale)));frames.append(clean(target))
    origin=head_origin(frames[1]);shifts=[]
    for index in range(1,4):
        current=head_origin(frames[index]);shift=(round(origin[0]-current[0]),origin[1]-current[1]);aligned=Image.new('RGBA',(256,256));aligned.alpha_composite(frames[index],shift);frames[index]=aligned;shifts.append(shift)
    output=RETOUCHED/variant;output.mkdir(parents=True,exist_ok=True)
    for file in ROWS[1]:frames[0].save(output/file)
    for file,frame in zip(ROWS[2],frames[1:]):frame.save(output/file)
    source_name=variant.replace('/','--')+'-float-held4.png';shutil.copy2(job['path'],SOURCES/source_name)
    return {'variant':variant,'kind':'float-held4','sourceFile':source_name,'hostImageSha256':hashlib.sha256(Path(job['path']).read_bytes()).hexdigest(),'scale':scale,'panels':[],'prompt':job['prompt'],'route':'host_image','paidApiRoute':False,'reference':'one fixed-limb floating pose; three compact held poses on one scale and registered head origin','shifts':shifts}

def main():
    parser=argparse.ArgumentParser();parser.add_argument('jobs',type=Path);args=parser.parse_args()
    SOURCES.mkdir(parents=True,exist_ok=True)
    jobs=json.loads(args.jobs.read_text(encoding='utf-8'))
    previous=SOURCES/'provenance.json'
    replaced={(j['variant'],j['kind']) for j in jobs}
    replaced.update((j['variant'],'dangling') for j in jobs if j['kind']=='held3')
    records=[r for r in json.loads(previous.read_text(encoding='utf-8')) if (r['variant'],r['kind']) not in replaced] if previous.exists() else []
    imported=[import_art(j) for j in jobs];records.extend(imported)
    (SOURCES/'provenance.json').write_text(json.dumps(records,ensure_ascii=False,indent=2),encoding='utf-8')
    print(json.dumps([{'variant':r['variant'],'kind':r['kind'],'panels':r['panels']} for r in imported],ensure_ascii=False))

if __name__=='__main__':main()
