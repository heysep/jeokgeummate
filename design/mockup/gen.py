import html
IC={'적금':'M4 21V13h4v8zM10 21V9h4v12zM16 21V4h4v17z','목표':'M6 21V4h12l-3 4 3 4H6','예금':'M3.500 9.500h17L12 4zM6 10v8M12 10v8M18 10v8M4 20.500h16','내 적금':'M6.500 3.500h11v17L12 16.500l-5.500 4z'}
def tabs(on):
    return '<div class="tb">'+''.join(f'<div class="{"on" if t==on else ""}"><svg viewBox="0 0 24 24"><path d="{d}"/></svg>{t}</div>' for t,d in IC.items())+'</div>'
TOP='''<div class="top"><div class="st"><span>9:52</span><svg viewBox="0 0 68 13" fill="currentColor"><rect x="0" y="8" width="3" height="5" rx="1"/><rect x="5" y="5.500" width="3" height="7.500" rx="1"/><rect x="10" y="3" width="3" height="10" rx="1"/><rect x="15" y="0" width="3" height="13" rx="1"/><path d="M32 2.200c2.600 0 5 1 6.800 2.700l1.200-1.300A11.500 11.500 0 0 0 32 .500c-3.100 0-5.900 1.200-8 3.100l1.200 1.300A9.800 9.800 0 0 1 32 2.200zm0 4c1.500 0 2.900.600 3.900 1.500l1.300-1.300A7.500 7.500 0 0 0 32 4.400c-2 0-3.900.800-5.200 2l1.300 1.300c1-.900 2.400-1.500 3.900-1.500zm0 3.600-2.500 0L32 12.500 34.500 9.800z"/><rect x="45.500" y=".600" width="19" height="11.800" rx="3.300" fill="none" stroke="currentColor" stroke-opacity=".4"/><rect x="47" y="2.100" width="13" height="8.800" rx="2"/><path d="M66 4.500v4c.800-.300 1.400-1.100 1.400-2s-.600-1.700-1.400-2z" opacity=".5"/></svg></div>
<div class="nv"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg><span class="ic"><svg width="14" height="14" viewBox="0 0 24 24" fill="#1a1917"><path d="M3 21v-7h5v7zM9.500 21V9h5v12zM16 21V3h5v18z"/></svg></span>적금 메이트<span class="cap"><svg width="18" height="4" viewBox="0 0 18 4" fill="#4e5968"><circle cx="2" cy="2" r="2"/><circle cx="9" cy="2" r="2"/><circle cx="16" cy="2" r="2"/></svg><i></i><svg width="16" height="16" viewBox="0 0 16 16" stroke="#4e5968" stroke-width="2" stroke-linecap="round"><path d="M2 2l12 12M14 2L2 14"/></svg></span></div></div>'''
def phone(main,on): return f'<div class="ph">{TOP}<div class="main">{main}</div><div class="dock">{tabs(on)}<div class="ad">광고</div></div></div>'
def page(n,css,a,b):
    open(f'{n}.html','w',encoding='utf8').write(f'<!doctype html><html lang="ko"><meta charset="utf-8"><title>적금 메이트 {n}안</title><link rel="stylesheet" href="base.css"><style>{css}</style><body>{phone(a,"적금")}{phone(b,"내 적금")}</body></html>')
ch='<i class="ch"></i>'

GL={'coin':'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm-4.600 6h1.700l1 4 1.100-4h1.600l1.100 4 1-4h1.700l-1.900 6.500h-1.600L12 11.700l-1.100 3.800H9.300z','bank':'M4 20V10h6v10zM14 20V4h6v16z','cal':'M7 2.500h2V5h6V2.500h2V5h3v16H4V5h3zM6.500 10v8.500h11V10z'}
def adrow(img,t): return f'<div class="l"><span class="k"><svg width="22" height="22" viewBox="0 0 24 24" fill="var(--gl)" fill-rule="evenodd"><path d="{GL[img]}"/></svg></span><div><b>{t}</b></div><span class="pill">광고 보고 열기</span></div>'
L='.l{display:flex;align-items:center;height:62px;gap:12px}.k{width:40px;height:40px;border-radius:50%;background:var(--kb);display:grid;place-items:center;flex:none}.k img{width:25px;height:25px}.l div{flex:1;line-height:1.35}.l div b{display:block;font-size:16px;font-weight:650}.l div small{font-size:14px;color:var(--sub);font-weight:500}.pill{height:36px;padding:0 12px;border-radius:10px;background:var(--kb);font-size:14px;font-weight:650;display:grid;place-items:center;color:#4e5968}'
# 1안 — 흰 묶음과 줄. 답 하나, 조건은 눌러서 바꾸는 줄
css1=':root{--ink:#191f28;--sub:#6b7684;--bg:#f2f4f6;--ac:#1b64da;--kb:#f2f4f6;--gl:#1b64da}'+L+"""
.h{padding:8px 4px 18px}.h p{font-size:16px;color:var(--sub);font-weight:500}.h b.n{display:block;font-size:32px;line-height:1.32;font-weight:700;letter-spacing:-.03em;font-variant-numeric:normal}
.sp{display:flex;gap:3px;height:8px;margin:12px 0 8px}.sp i{border-radius:4px;background:#c9d3df}.sp i+i{background:var(--ac)}
.lg{display:flex;justify-content:space-between;font-size:14px;font-weight:550;color:var(--sub)}.lg em{font-style:normal;color:var(--ac);font-weight:650}
.c{background:#fff;border-radius:20px;padding:5px 20px;margin-bottom:12px}
.r{display:flex;align-items:center;height:49px;gap:8px}.r span{color:#4e5968;flex:1;font-weight:500}.r b{font-weight:650;font-size:17px}
.btn{height:54px;border-radius:16px;background:var(--ac);color:#fff;font-weight:650;font-size:17px;display:grid;place-items:center;margin-bottom:12px}"""
a1=f"""<div class="h"><p>24개월 뒤 받는 돈</p><b class="n">12,500,000원</b><div class="sp"><i style="flex:96"></i><i style="flex:4"></i></div><div class="lg"><span>넣는 돈 1,200만원</span><em>이자 50만원</em></div></div>
<div class="c"><div class="r"><span>매달</span><b>50만원</b>{ch}</div><div class="r"><span>기간</span><b>24개월</b>{ch}</div><div class="r"><span>금리</span><b>연 4%</b>{ch}</div><div class="r"><span>세금</span><b>비과세</b>{ch}</div></div><div class="btn">광고 보고 내 적금에 저장</div>
<div class="c">{adrow('coin','중도해지 금액')}{adrow('bank','일반 과세와 비교')}</div>"""
b1=f"""<div class="h"><p>여행 자금, 103일 남음</p><b class="n">3,657,739원</b><div class="sp"><i style="flex:8;background:var(--ac)"></i><i style="flex:4;background:#dce1e7"></i></div><div class="lg"><em>240만원 넣음</em><span>4번 남음</span></div></div>
<div class="btn">12월 납입했어요</div>
<div class="c">{adrow('coin','지금 해지하면')}{adrow('cal','월별 금액')}</div>
<div class="c"><div class="l"><span class="k"><img src="img/cap.png" alt=""></span><div><b>17,587,500원</b><small>청년 우대형 적금, 622일 남음</small></div>{ch}</div><div class="l"><span class="k"><img src="img/bag.png" alt=""></span><div><b>1,215,397원</b><small>내 적금, 만기 지남</small></div>{ch}</div></div>"""
page(1,css1,a1,b1)
# 2안 — 기간을 고르는 그래프
css2=':root{--ink:#17191c;--sub:#6a7078;--bg:#fff;--ac:#0b8457;--kb:#f3f5f6;--gl:#0b8457}'+L+"""
.h{padding:8px 4px 0}.h b{display:block;font-size:26px;line-height:1.38;font-weight:700;letter-spacing:-.035em;font-variant-numeric:normal}.h b em{font-style:normal;color:var(--ac)}.h p{color:var(--sub);font-weight:500}
.g{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;height:208px;margin:10px 4px 14px;align-items:end;text-align:center}
.g div{font-size:14px;font-weight:600;color:var(--sub)}.g i{display:block;width:44px;border-radius:8px 8px 0 0;background:#cfe6db;margin:6px auto 0}.g u{display:block;text-decoration:none;border-top:1px solid #dfe3e6;padding-top:7px;margin:0 -6px}.g .on{color:var(--ink);font-weight:700}.g .on i{background:var(--ac)}
.r{display:flex;align-items:center;height:50px;gap:8px;padding:0 4px}.r span{color:#4e5968;flex:1;font-weight:500}.r b{font-weight:650;font-size:17px}
.btn{height:54px;border-radius:16px;background:var(--ac);color:#fff;font-weight:650;font-size:17px;display:grid;place-items:center;margin:8px 0 6px}
.m{display:grid;grid-template-columns:repeat(6,1fr);gap:10px 8px;margin:20px 0 16px}.m i{font-style:normal;aspect-ratio:1;border-radius:50%;display:grid;place-items:center;font-size:15px;font-weight:650;background:#d5ebe1;color:#0a5f40}.m .n{background:#fff;color:var(--ac);box-shadow:inset 0 0 0 2px var(--ac)}.m .e{background:#f3f5f6;color:#737a83}"""
P=[('6개월',303,'303만'),('12개월',613,'613만'),('24개월',1250,'1,250만'),('36개월',1911,'1,911만')]
g=''.join(f'<div class="{"on" if n=="24개월" else ""}">{i}<i style="height:{v/1911*150:.0f}px"></i><u>{n}</u></div>' for n,v,i in P)
a2=f"""<div class="h"><b>24개월 뒤<br><em>1,250만원</em>을 받아요</b><p>이자 50만원</p></div><div class="g">{g}</div>
<div class="r"><span>매달</span><b>50만원</b>{ch}</div><div class="r"><span>금리</span><b>연 4%, 비과세</b>{ch}</div>
<div class="btn">광고 보고 내 적금에 저장</div>{adrow('coin','중도해지 금액')}"""
ms=''.join(f'<i class="{"n" if k==9 else "e" if k>9 else ""}">{(k+3)%12 or 12}월</i>' for k in range(1,13))
b2=f"""<div class="h"><b>여행 자금<br>103일 뒤 <em>365만원</em></b></div><div class="m">{ms}</div>
<div class="btn" style="margin-top:0">12월 납입했어요</div>
<div class="r"><span>넣은 돈</span><b>2,400,000원</b></div>{adrow('coin','지금 해지하면')}
<div class="l"><span class="k"><img src="img/cap.png" alt=""></span><div><b>17,587,500원</b><small>청년 우대형 적금, 622일 남음</small></div>{ch}</div>"""
page(2,css2,a2,b2)
# 3안 — 문장 하나. 값을 누르면 바뀐다
css3=':root{--ink:#1b1a17;--sub:#6f6a5f;--bg:#fff6d9;--ac:#1b1a17;--kb:#f7f4ea;--gl:#8a6400}'+L+"""
.h{padding:6px 4px 22px;position:relative}.h b{display:block;font-size:28px;line-height:1.5;font-weight:700;letter-spacing:-.035em;font-variant-numeric:normal}.h u{text-decoration:none;border-bottom:3px solid #ffc42e}.h img{position:absolute;right:0;top:0;width:104px}
.c{background:#fff;border-radius:24px;padding:20px 20px 8px;height:600px}
.n small{font-size:15px;color:var(--sub);font-weight:500}.n b{display:block;font-size:32px;font-weight:700;letter-spacing:-.03em;line-height:1.3;font-variant-numeric:normal}
.r{display:flex;align-items:center;height:46px;gap:8px}.r span{flex:1;color:var(--sub);font-weight:500}.r b{font-weight:650;font-size:17px}
.btn{height:54px;border-radius:27px;background:#ffc42e;font-weight:700;font-size:17px;display:grid;place-items:center;margin:10px 0 8px}
.bar{height:10px;border-radius:5px;background:#f3efe2;margin:14px 0 6px}.bar i{display:block;height:100%;width:66.7%;border-radius:5px;background:#ffc42e}"""
a3=f"""<div class="h"><b>매달 <u>50만원</u>씩<br><u>24개월</u> 넣으면<br>이자 <u>연 4%</u>, <u>비과세</u></b><img src="img/seed.png" alt=""></div>
<div class="c"><div class="n"><small>만기에 받는 돈</small><b>12,500,000원</b></div><div class="r" style="margin-top:6px"><span>넣는 돈</span><b>12,000,000원</b></div><div class="r"><span>이자</span><b>500,000원</b></div><div class="btn">광고 보고 내 적금에 저장</div>{adrow('coin','중도해지 금액')}{adrow('bank','일반 과세와 비교')}</div>"""
b3=f"""<div class="h"><b>여행 자금<br>103일 남았어요</b><img src="img/trip.png" alt="" style="width:92px;top:-4px"></div>
<div class="c"><div class="n"><small>만기에 받는 돈</small><b>3,657,739원</b></div><div class="bar"><i></i></div><div class="r"><span>8개월째 넣은 돈</span><b>2,400,000원</b></div><div class="btn">12월 납입했어요</div>{adrow('coin','지금 해지하면')}<div class="l"><span class="k"><img src="img/cap.png" alt=""></span><div><b>17,587,500원</b><small>청년 우대형 적금, 622일 남음</small></div>{ch}</div></div>"""
page(3,css3,a3,b3)
