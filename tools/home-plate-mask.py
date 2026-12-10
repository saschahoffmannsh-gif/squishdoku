import cv2,numpy as np
from scipy import ndimage as ndi
im=cv2.imread('/workspace/squish-doku/tools/art/home-island-with-hamster.webp',cv2.IMREAD_UNCHANGED)  # BGRA
bgr=im[:,:,:3];a=im[:,:,3]
hsv=cv2.cvtColor(bgr,cv2.COLOR_BGR2HSV).astype(float)
H,S,V=hsv[...,0]*2,hsv[...,1]/255,hsv[...,2]/255
grey=(S<.31)&(V>.12)&(V<.95)&((H<62)|(S<.12))
box=np.zeros(a.shape,bool);box[105:318,165:335]=True
m=grey&box&(a>200)
# ears + nose + paws + eyes: pinkish (H<30 or >330) with moderate sat, or dark eye pixels, inside the loose silhouette
pink=((H<28)|(H>335))&(S>.12)&(S<.6)&(V>.55)&box
yy,xx=np.mgrid[:a.shape[0],:a.shape[1]];m|=pink&~((xx<192)&(yy>235))   # exclude mailbox region below by y; feet handled below
m=ndi.binary_closing(m,iterations=4);m=ndi.binary_fill_holes(m)
m=ndi.binary_opening(m,iterations=2)
lab,n=ndi.label(m);sz=ndi.sum(m,lab,range(1,n+1));m=lab==(1+int(np.argmax(sz)))
cv2.imwrite('mask0.png',(m*255).astype(np.uint8))
vis=bgr.copy();vis[m]=(vis[m]*.4+np.array([255,0,255])*.6).astype(np.uint8)
cv2.imwrite('vis0.png',cv2.resize(vis[90:340,150:350],None,fx=4,fy=4,interpolation=cv2.INTER_NEAREST))
