"""Draw Almukhbity TV's original geometric emblem and typographic wordmark."""
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
root=Path(__file__).resolve().parents[1]
public=root/'public'; mobile=root/'mobile/assets'
S=1024; im=Image.new('RGBA',(S,S),(8,10,9,255)); d=ImageDraw.Draw(im)
# A has an open geometric counter; the amber triangle identifies video, not a copied logo.
d.rounded_rectangle((35,35,989,989),radius=220,fill='#10241A',outline='#49624B',width=12)
d.rounded_rectangle((61,61,963,963),radius=195,outline='#223A2B',width=5)
# Asymmetric folded A, with space for a forward arrow.
d.polygon([(216,768),(449,220),(538,220),(782,768),(656,768),(495,370),(340,768)],fill='#B9DA80')
d.polygon([(429,552),(606,643),(429,734)],fill='#E4C780')
# small square geometry from the brand's Islamic-architecture inspiration
# Gold crescent-like lines are not used to imitate another social platform's mark.
d.rounded_rectangle((750,174,804,228),radius=11,fill='#E4C780')
for size,name in [(192,'icon-192.png'),(512,'icon-512.png'),(180,'apple-touch-icon.png')]:im.resize((size,size),Image.Resampling.LANCZOS).save(public/name,optimize=True)
im.resize((512,512),Image.Resampling.LANCZOS).save(mobile/'icon.png',optimize=True)
logo=Image.new('RGBA',(1050,228),(0,0,0,0));logo.alpha_composite(im.resize((190,190),Image.Resampling.LANCZOS),(14,19));draw=ImageDraw.Draw(logo)
font='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';f=ImageFont.truetype(font,86); tv=ImageFont.truetype(font,62)
label='ALMUKHBITY'; width=draw.textlength(label,font=f); draw.text((229,69),label,font=f,fill='#F7F8F6',stroke_width=0)
x=int(229+width+18);draw.rounded_rectangle((x,75,x+126,151),radius=19,fill='#B9DA80');draw.text((x+21,78),'TV',font=tv,fill='#15251A')
# Crop only the unused transparent canvas at the right, keep exact word mark.
logo=logo.crop((0,0,min(1050,x+140),228));logo.save(public/'logo.png',optimize=True);logo.save(mobile/'logo.png',optimize=True)
