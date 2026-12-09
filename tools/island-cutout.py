# Cut the generated island diorama (rendered on white) into a transparent webp.
# usage: python3 tools/island-cutout.py <island.jpg> <sky.jpg>
import sys
from PIL import Image, ImageFilter, ImageDraw
import numpy as np
im=Image.open(sys.argv[1]).convert('RGB')
a=np.asarray(im).astype(float)
d=255-a.min(axis=2)
bg=Image.fromarray(((d<28)*255).astype(np.uint8),'L').convert('RGB')
W,H=bg.size
seeds=[(x,y) for x in range(0,W,8) for y in (0,H-1)]+[(x,y) for y in range(0,H,8) for x in (0,W-1)]
# enclosed sky pockets between trees/hamster/barn (upper third only, so white on the island stays)
seeds+=[(x,y) for x in range(0,W,6) for y in range(0,int(H*.36),6) if d[y,x]<6]
for s in seeds:
  if bg.getpixel(s)==(255,255,255): ImageDraw.floodfill(bg,s,(255,0,0))
b=np.asarray(bg);m=(b[...,0]==255)&(b[...,1]==0)
soft=np.clip((d-6)/40,0,1)
al=np.asarray(Image.fromarray(((~m)*255).astype(np.uint8),'L').filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1.2)))/255.0
alpha=np.where(m,np.minimum(al,soft),al)
A=alpha[...,None]
rgb=np.clip(np.where(A>0.03,(a-255*(1-A))/np.maximum(A,1e-3),a),0,255)
o=Image.fromarray(np.dstack([rgb,alpha*255]).astype(np.uint8),'RGBA')
o=o.crop(o.getbbox());o=o.resize((round(o.width*.78),round(o.height*.78)),Image.LANCZOS)
print(o.size)
o.save('src/img/home-island.webp',quality=82,method=6)
Image.open(sys.argv[2]).convert('RGB').save('src/img/sky-bg.webp',quality=72,method=6)
p=Image.new('RGBA',o.size,(40,60,90,255));p.alpha_composite(o);p.save('/tmp/isl-prev2.png')
