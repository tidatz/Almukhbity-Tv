"""Generate original, name-only Almukhbity TV identity. No monogram."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
root=Path(__file__).resolve().parents[1]
public=root/'public'; mobile=root/'mobile/assets'
font='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
white='#F7F7F4'; gold='#E6C578'; black='#080A0A'
def fitted(draw,text,width,start=180):
    size=start
    while size>10:
        f=ImageFont.truetype(font,size)
        if draw.textlength(text,font=f)<=width:return f
        size-=2
def center(draw,text,f,cx,cy,color):
    draw.text((cx,cy),text,font=f,fill=color,anchor='mm')
# Full name on every launcher tile, balanced in two lines.
im=Image.new('RGB',(1024,1024),black); d=ImageDraw.Draw(im)
d.rounded_rectangle((31,31,993,993),radius=222,fill='#101312',outline='#343A34',width=8)
d.rounded_rectangle((112,112,912,912),radius=182,outline='#272E28',width=4)
f=fitted(d,'ALMUKHBITY',760,142);center(d,'ALMUKHBITY',f,512,420,white)
f=ImageFont.truetype(font,242);center(d,'TV',f,512,620,gold)
d.rounded_rectangle((385,785,639,798),radius=7,fill=gold)
for size,name in [(192,'icon-192.png'),(512,'icon-512.png'),(180,'apple-touch-icon.png')]:
    im.resize((size,size),Image.Resampling.LANCZOS).save(public/name,optimize=True)
im.resize((512,512),Image.Resampling.LANCZOS).save(mobile/'icon.png',optimize=True)
# Compact horizontal wordmark; no separate letter symbol, no musical-note icon.
logo=Image.new('RGBA',(1500,220),(0,0,0,0)); draw=ImageDraw.Draw(logo)
f=ImageFont.truetype(font,139);tv=ImageFont.truetype(font,139)
name='ALMUKHBITY'; width=draw.textlength(name,font=f); gap=30
draw.text((14,110),name,font=f,fill=white,anchor='lm')
draw.text((14+width+gap,110),'TV',font=tv,fill=gold,anchor='lm')
logo=logo.crop((0,0,int(14+width+gap+draw.textlength('TV',font=tv)+14),220))
logo.save(public/'logo.png',optimize=True);logo.save(mobile/'logo.png',optimize=True)
