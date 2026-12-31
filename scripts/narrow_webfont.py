# 본문 글꼴(Gothic A1)을 가로로 좁힌 웹폰트를 만든다. 근거: docs/decisions/presentation-and-typography.md#adr-011
# 준비: pip install fonttools brotli. 최신 브라우저의 User-Agent로 Google Fonts의 Gothic A1 스타일시트를 받고,
#       그 안에 적힌 woff2 파일을 한 폴더에 모두 내려받는다.
# 사용: python3 scripts/narrow_webfont.py <스타일시트> <woff2 폴더> <출력 폴더> <배율, 예: 0.95>
# 결과: 굵기-조각 이름의 woff2와 font.css. 배율을 바꾸면 출력 폴더 이름도 바꿔 옛 파일이 캐시에서 섞이지 않게 한다.
import sys,re,os
from fontTools.ttLib import TTFont
css,src,out,k=sys.argv[1:4]+[float(sys.argv[4])]
FAM='Gothic A1 Narrow'; os.makedirs(out,exist_ok=True)
def narrow(p,q):
    f=TTFont(p); g=f['glyf']; hm=f['hmtx']; names=f.getGlyphOrder()
    for n in names:                       # 윤곽 점과 부품 위치만 가로로 줄인다(구조는 그대로)
        x=g[n]
        if x.isComposite():
            for c in x.components:
                assert hasattr(c,'x')
                t=getattr(c,'transform',None); assert t is None or (t[0][1]==0 and t[1][0]==0),n
                c.x=round(c.x*k)
        elif x.numberOfContours>0:
            x.coordinates.scale((k,1)); x.coordinates.toInt()
    for n in names:
        x=g[n]; a,_=hm[n]
        if x.numberOfContours: x.recalcBounds(g)
        hm[n]=(round(a*k),x.xMin if x.numberOfContours else 0)
    if 'GPOS' in f and f['GPOS'].table.LookupList:
        def sv(v):
            if v:
                for a in('XPlacement','XAdvance'):
                    if getattr(v,a,None): setattr(v,a,round(getattr(v,a)*k))
        for l in f['GPOS'].table.LookupList.Lookup:
            for s in l.SubTable:
                s=getattr(s,'ExtSubTable',s)
                assert s.LookupType==2,s.LookupType
                if s.Format==1:
                    for ps in s.PairSet:
                        for r in ps.PairValueRecord: sv(r.Value1); sv(r.Value2)
                else:
                    for c in s.Class1Record:
                        for r in c.Class2Record: sv(r.Value1); sv(r.Value2)
    o=f['OS/2']; o.xAvgCharWidth=round(o.xAvgCharWidth*k)
    for r in f['name'].names:
        if r.nameID in(1,3,4,6,16):
            s=str(r); r.string=s.replace('GothicA1','GothicA1Narrow').replace('Gothic A1',FAM)
    f.flavor='woff2'; f.save(q)
txt=open(css).read(); rows=[]; 
for m in re.finditer(r'(?:/\*\s*(\S+)\s*\*/\s*)?@font-face\s*\{(.*?)\}',txt,re.S):
    b=m[2]; w=re.search(r'weight: (\d+)',b)[1]; u=re.search(r'url\((.*?)\)',b)[1]; ur=re.search(r'unicode-range: (.*?);',b)[1]
    base=os.path.basename(u); s=re.search(r'\.(\d+)\.woff2$',base); tag=s[1] if s else m[1]
    name=f'{w}-{tag}.woff2'; narrow(f'{src}/{base}',f'{out}/{name}')
    rows.append(f"@font-face{{font-family:'{FAM}';font-style:normal;font-weight:{w};font-display:swap;src:url({name}) format('woff2');unicode-range:{ur}}}")
assert len(set(re.findall(r'url\((.*?)\)',''.join(rows))))==len(rows)
open(f'{out}/font.css','w').write('\n'.join(rows))
print(len(rows))
