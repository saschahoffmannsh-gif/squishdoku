import cv2,numpy as np
from scipy import ndimage as ndi
exec(open('home-plate-mask.py').read().split("cv2.imwrite('mask0.png'")[0])   # gives im,bgr,a,H,S,V,m
h,w=a.shape
yy,xx=np.mgrid[:h,:w]
# ---- hamster mask: hull of the grey/pink blob, minus wood/red/metal occluders
pts=cv2.findNonZero(m.astype(np.uint8));hull=cv2.convexHull(pts)
hm=np.zeros((h,w),np.uint8);cv2.fillConvexPoly(hm,hull,1);hm=hm.astype(bool)
wood=((H>=8)&(H<=48)&(S>.38)&(V>.2))
red=(((H<14)|(H>340))&(S>.55)&(V>.25))
occ0=(wood|red)&(a>200)
occ0=ndi.binary_opening(occ0,iterations=1)
M=hm&~((occ0&(yy>255)))&~((xx<190)&(yy>232)&(red|(S>.5)))
M&=a>0
# the hull pulls in the left bush (green) / grass: keep only non-green pixels
green=(H>58)&(H<170)&(S>.3)
M&=~green|((yy<200)&(a>0)&(H<170)&False)
M=ndi.binary_opening(M,iterations=1);M=ndi.binary_fill_holes(M)
lab,n=ndi.label(M);sz=ndi.sum(M,lab,range(1,n+1));M=lab==(1+int(np.argmax(sz)))
feet=np.zeros((h,w),np.uint8);cv2.ellipse(feet,(216,307),(12,7),0,0,360,1,-1);cv2.ellipse(feet,(300,299),(7,6),0,0,360,1,-1);feet=feet.astype(bool)
M|=feet&(a>0)
# contact shadow on the grass under the feet: dark grass just below/around the body
lowm=cv2.GaussianBlur(V.astype(np.float32),(0,0),9)
shadow=(yy>268)&(yy<326)&(xx>190)&(xx<335)&green&(V<lowm*.93)
Md=ndi.binary_dilation(M,iterations=2)|ndi.binary_dilation(shadow,iterations=2)&ndi.binary_dilation(M,iterations=14)
Md|=ndi.binary_dilation(Md,structure=np.ones((1,1)),iterations=1)&False
bot=ndi.binary_dilation(M,structure=np.ones((3,3)),iterations=12)&(yy>283)&(xx>178)&(xx<335)&~(occ0&~feet)&~((xx<192)&(yy>232))
Md|=bot
Md&=~(occ0&(yy>255)&~feet)&~((xx<192)&(yy>232)&(red|(S>.5)))
cv2.imwrite('mask1.png',(Md*255).astype(np.uint8))
# ---- region classes
hill=lambda x:190+(x-250)*(-.05)         # horizon of the grassy hill behind the hamster
# foliage of the left tree behind the left ear: left/above of the line (212,127)-(165,158)
def foliage(x,y):
    return (y<127+(212-x)*(158-127)/(212-165))&(x<222)&(x>150)|((y<127)&(x<221)&(x>160)&(y>96))
F=Md&foliage(xx,yy)&(yy<165)
S_=Md&~F&(yy<hill(xx))
G=Md&~F&~S_
print('px',Md.sum(),F.sum(),S_.sum(),G.sum())
# ---- fill colours
rgb=bgr.copy()
# make transparent pixels take the nearest opaque colour so they don't leak into inpainting
opq=(a>128)&~Md
idx=ndi.distance_transform_edt(~opq,return_distances=False,return_indices=True)
rgb=rgb[idx[0],idx[1]]
out=rgb.copy()
def inp(mask,r=6):
    global out
    out=cv2.inpaint(out,(mask*255).astype(np.uint8),r,cv2.INPAINT_TELEA)
# grass: lit grass extrapolated from the sunny patch right of the hamster (plane fit of the colour + its grain, mirrored)
occw=ndi.binary_dilation(occ0&(yy>225),iterations=3)&~feet
Gm=ndi.binary_dilation(G,iterations=1)
inp(Gm|F|occw,5)
dx0,dx1,dy0,dy1=336,390,194,240
donor=bgr[dy0:dy1,dx0:dx1].astype(np.float32)
low=cv2.GaussianBlur(donor,(0,0),5);dh,dw=donor.shape[:2]
gy,gx=np.mgrid[:dh,:dw];A=np.stack([np.ones(dh*dw),0*gx.ravel(),gy.ravel()+dy0],1)
coef=[np.linalg.lstsq(A,low[...,c].ravel(),rcond=None)[0] for c in range(3)]
Y,X=np.mgrid[:h,:w];Y=np.clip(Y,dy0-8,dy1+40);plane=np.stack([c[0]+c[1]*X+c[2]*Y for c in coef],-1).astype(np.float32)
dhf=(donor-low)[4:-4,4:-4]
dm=np.vstack([dhf,dhf[::-1]]);dm=np.hstack([dm,dm[:,::-1]]);dh2,dw2=dm.shape[:2]
tile=np.tile(dm,(h//dh2+1,w//dw2+1,1))[:h,:w];tile=np.roll(tile,(11,23),(0,1))
fillG=plane+tile*1.15
Gd=ndi.binary_dilation(G,iterations=2)
wgt=cv2.GaussianBlur(ndi.binary_erosion(G,iterations=3).astype(np.float32),(0,0),3)[...,None]
o=out.astype(np.float32);o=o*(1-wgt)+fillG*wgt
o=np.where(Gd[...,None]&(wgt<.01),fillG*0.0+o,o)
# foliage grain
fd=bgr[40:100,60:110].astype(np.float32);fhf=fd-cv2.GaussianBlur(fd,(0,0),2.0)
ft=np.tile(fhf,(h//60+1,w//50+1,1))[:h,:w]
o+=ft*cv2.GaussianBlur(F.astype(np.float32),(0,0),1.2)[...,None]*.8
out=np.clip(o,0,255).astype(np.uint8)
newa=a.copy();newa[S_]=0
# soften alpha edge of sky cut (1px)
af=cv2.GaussianBlur(newa.astype(np.float32),(0,0),.6);edge=ndi.binary_dilation(S_,iterations=2)
newa=np.where(edge,np.clip(af,0,255),newa).astype(np.uint8);newa[S_]=0
# keep everything outside the hole bit-identical
keep=~ndi.binary_dilation(Md,iterations=1)
out[keep]=bgr[keep];newa[keep]=a[keep]
res=np.dstack([out,newa])
cv2.imwrite('plate.png',res)
cv2.imwrite('plate.webp',res,[cv2.IMWRITE_WEBP_QUALITY,92])
# ---- occluder overlay + static hamster cutout (original pixels)
box=np.zeros((h,w),bool);box[225:350,148:345]=True
occ=(occ0|ndi.binary_dilation(occ0,iterations=1)&(S>.25))&box&~M&~feet
occ=ndi.binary_closing(occ,iterations=2);occ=ndi.binary_fill_holes(occ)
occ&=box&~M&(a>200)&((yy>232))
np.save('M.npy',M);np.save('occ.npy',occ);np.save('Md.npy',Md)
x0,y0,x1,y1=148,96,345,350
def crop(arr):return arr[y0:y1,x0:x1]
fa=np.where(occ,255,0).astype(np.uint8);fa=cv2.GaussianBlur(fa,(0,0),.5)
front=np.dstack([bgr,fa]);cv2.imwrite('front.png',crop(front))
ha=np.where(M|occ,255,0).astype(np.uint8);ha=cv2.GaussianBlur(ha,(0,0),.5)
ham=np.dstack([bgr,ha]);cv2.imwrite('hamster.png',crop(ham))
bg=np.zeros((h,w,3),np.uint8);bg[:]=(230,170,90)
def comp(rgba):
    al=rgba[...,3:4]/255.;return (rgba[...,:3]*al+bg*(1-al)).astype(np.uint8)
cv2.imwrite('plate-view.png',cv2.resize(comp(res)[90:340,150:350],None,fx=4,fy=4,interpolation=cv2.INTER_CUBIC))
cv2.imwrite('full-view.png',comp(res))
print('dbg',Md[230,270],G[230,270],S_[230,270],F[230,270],wgt[230,270],M[230,270],out[230,270],bgr[230,270])
cv2.imwrite('Gdbg.png',(G*255).astype(np.uint8))
