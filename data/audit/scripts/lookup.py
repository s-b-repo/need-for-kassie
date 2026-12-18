import sys,math
sys.path.insert(0,'.')
import packlib as P
from cands import C
def near(lat,lon,rad=90):
    x,y=P.fwd(lat,lon); out=[]
    tx,ty=math.floor(x/500),math.floor(y/500)
    for dx in(-1,0,1):
        for dy in(-1,0,1):
            k=f'{tx+dx}_{ty+dy}'; t=P.tile(k)
            if not t: continue
            for i,rec in enumerate(t.get('b',[])):
                h,base,src,kind,name,outer=rec[:6]
                r=P.ring_abs(k,outer); ins=P.inside(r,x,y); d=0 if ins else P.dist_ring(r,x,y)
                if d<=rad:
                    a,c=P.area_centroid(r)
                    out.append(dict(d=d,h=h/10,base=base/10,src=src,kind=P.M['building_types'][kind],name=t['n'][name] if name>=0 else '',area=a,key=k,i=i,ring=r,holes=[P.ring_abs(k,hh) for hh in (rec[6] if len(rec)==7 else [])]))
    return x,y,out
if __name__=='__main__':
    for c in C:
        x,y,o=near(c[1],c[2])
        print(f"== {c[0]}  ref {c[3]} m  x={x:.0f} y={y:.0f}")
        cont=[b for b in o if b['d']==0]
        rest=sorted([b for b in o if b['d']>0 and (b['h']>=25 or b['name'])],key=lambda b:b['d'])[:5]
        for b in sorted(cont,key=lambda b:-b['h'])[:6]: print(f"   IN   h={b['h']:6.1f} base={b['base']:5.1f} src={b['src']} {b['kind'][:6]:6} area={b['area']:7.0f} {b['name'][:40]}")
        for b in rest: print(f"   {b['d']:4.0f}m h={b['h']:6.1f} base={b['base']:5.1f} src={b['src']} {b['kind'][:6]:6} area={b['area']:7.0f} {b['name'][:40]}")
