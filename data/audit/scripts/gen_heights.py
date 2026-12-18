import sys, json, csv, math, os
sys.path.insert(0, '.')
import packlib as P
from lookup import near
PROJ = '/run/media/kali/632F-C23C/Game Files/Need for Kassie'
CT = 'https://www.skyscrapercenter.com/building/'; WD = 'https://www.wikidata.org/wiki/'; WPL = 'https://en.wikipedia.org/wiki/List_of_tallest_buildings_in_South_Africa'
CTS = 'CTBUH/CVU Skyscraper Center, read 2026-12-17'
# name, lat, lon, pack height expected, pack area, reference, kind, source, url, note, action
ROWS = [
 ('Carlton Centre', -26.20540, 28.04702, 222.5, 2385, 201.2, 'architectural', CTS, CT+'carlton-centre/1218', 'The pack value 222.5 m is the height to the tip of the rooftop mast; the roof line is 201.2 m (49 floors).', 'override'),
 ('Radio Park Building (SABC tower)', -26.18660, 28.01087, 140.0, 1452, 150.9, 'architectural', CTS, CT+'radio-park-building/42800', 'Antenna tip 166.4 m per Wikipedia infobox.', 'override'),
 ('Michelangelo Towers', -26.10646, 28.05403, 140.0, 340, 140.0, 'architectural', CTS, CT+'michelangelo-tower/4345', 'Two concentric footprints contain this point (938 m2 shaft, 340 m2 crown). Since pack b4379e618f04 the untagged parts inherit height=140 from OSM way 851859415, so the pack agrees (packs before it had estimates of 60.1 m and 71.8 m). Kept as an override to pin the cited height if a rebuild loses the inherited tag.', 'override'),
 ('ABSA Tower (Johannesburg)', -26.20627, 28.04997, 120.0, 1179, 140.0, 'architectural', CTS, CT+'absa-building/4356', '31 floors, 160 Main Street.', 'override'),
 ('Civitas Building', -25.74117, 28.18961, 23.2, 8189, 112.8, 'architectural', CTS, CT+'civitas-building/22756', 'The single 8,189 m2 outline covers podium and tower together; applying 112.8 m to all of it overstates the bulk. No height tag in OSM, pack value is an estimate (16.8 m before pack b4379e618f04).', 'override'),
 ('Southern Life Centre', -26.20571, 28.03655, 60.0, 2047, 138.0, 'architectural', 'Wikidata Q7570086 (CC0) and Wikipedia list; not found on the CTBUH city page', WD+'Q7570086', 'OSM way 338685246 is tagged height=60 with building:levels=30, which contradict each other.', 'override'),
 ('PwC Tower', -26.01716, 28.10656, 87.5, 1649, 106.0, 'architectural', 'Wikipedia, List of tallest buildings in South Africa (106 m, 26 floors); not checked against CTBUH', WPL, 'Pack value is 26 storeys converted to metres.', 'override'),
 ('Telkom Tower South', -25.74410, 28.18596, 108.0, 1619, 118.9, 'architectural', CTS, CT+'telkom-tower-south/22758', '', 'override'),
 ('South African Reserve Bank Building', -25.74532, 28.19597, 142.0, 1095, 148.0, 'architectural', CTS, CT+'reserve-bank-building/4120', 'Adjacent small parts at 129 m and 132 m are separate records and are not changed by this entry. Wikidata gives 150 m.', 'override'),
 ('Marble Towers', -26.20172, 28.04749, 148.0, 2419, 152.1, 'architectural', CTS, CT+'marble-towers/3876', '', 'override'),
 ('Trust Bank Centre', -26.20603, 28.04446, 136.0, 859, 140.0, 'architectural', CTS, CT+'trust-bank-centre/4357', '', 'override'),
 # audit only
 ('The Leonardo', -26.10430, 28.05565, 227.0, 1558, 227.9, 'architectural', CTS, CT+'the-leonardo/22606', 'Tip 229.3 m. Wikipedia quotes 234 m.', 'ok'),
 ('Ponte Tower', -26.19058, 28.05717, 173.0, 751, 172.8, 'architectural', CTS, CT+'ponte-tower/2610', '', 'ok'),
 ('Standard Bank Centre', -26.20662, 28.03951, 139.0, 858, 139.0, 'architectural', CTS, CT+'standard-bank-centre/4368', '', 'ok'),
 ('ABSA Building (Pretoria)', -25.74727, 28.19356, 130.0, 2370, 132.0, 'architectural', CTS, CT+'absa-building/4522', '', 'ok'),
 ('Telkom Tower North', -25.74319, 28.18613, 115.0, 1628, 115.5, 'architectural', CTS, CT+'telkom-tower-north/22759', '', 'ok'),
 ('National Treasury Building', -25.74452, 28.19001, 118.0, 1289, 118.3, 'architectural', CTS, CT+'national-treasury-building/22757', '', 'ok'),
 ('Hillbrow Tower', -26.18699, 28.04928, 270.0, 9, 269.0, 'tip', 'Wikidata Q1563940 (CC0); Wikipedia infobox', WD+'Q1563940', 'Stack of building parts; top part reaches 270 m.', 'ok'),
 ('Sentech (Brixton) Tower', -26.19238, 28.00687, 234.0, 2, 237.0, 'tip', 'Wikidata Q1364681 (CC0); Wikipedia infobox', WD+'Q1364681', 'Stack of building parts; top part reaches 234 m.', 'ok'),
 ('Lukasrand Tower', -25.76621, 28.20568, 198.0, 272, 198.0, 'tip', 'Wikipedia infobox (antenna spire 198 m); Wikidata Q1702028', WD+'Q1702028', '', 'ok'),
 ('Highpoint Hillbrow', -26.18940, 28.04863, 105.0, 82, 105.0, 'architectural', 'Wikidata Q16916277 (CC0)', WD+'Q16916277', '', 'ok'),
 ('Voortrekker Monument', -25.776389, 28.175833, 40.0, 250, 40.0, 'roof', 'Wikidata Q963472 (CC0)', WD+'Q963472', '', 'ok'),
 ('Nizamiye Mosque (dome)', -26.01417, 28.12917, 31.0, 518, 32.0, 'roof', 'Wikipedia infobox: maximum height 32 m, minarets 55 m', 'https://en.wikipedia.org/wiki/Nizamiye_Mosque', 'The four 55 m minarets were not looked for in the pack.', 'ok'),
 ('KwaDukuza eGoli Hotel Tower 1', -26.20149, 28.04645, 130.0, 186, 140.0, 'architectural', CTS, CT+'kwadukuza-egoli-hotel-tower-1/4321', 'Built from several parts; the tallest part is 130 m and only 186 m2. Needs a look at the part layout before changing.', 'review'),
 ('Sandton City Office Tower', -26.10843, 28.05396, 110.0, 1330, 141.0, 'architectural', 'Wikipedia list (141 m, 22 floors); OSM tag says 110 m; not on the CTBUH city page', WPL, 'Sources disagree by 31 m and 141 m over 22 floors is unusual. Not overridden.', 'disputed'),
 ('Schlesinger Building', -26.19490, 28.04118, 70.0, 1052, 110.0, 'architectural', 'Wikidata Q7431694 and Wikipedia list (110 m, 21 floors); OSM tag says 70 m', WD+'Q7431694', '21 floors fit 70 to 80 m better than 110 m. Not overridden.', 'disputed'),
 ('UCS Building (Braamfontein Gate)', -26.19429, 28.03987, 120.0, 1145, 128.0, 'architectural', 'Wikidata Q7864129 (CC0); OSM way 58722155 links the same item and is tagged 120 m', WD+'Q7864129', 'Single uncited figure. Not overridden.', 'disputed'),
 ('Kine Centre', -26.20457, 28.04630, 128.0, 1437, 123.0, 'architectural', 'Wikidata Q6410662 (CC0); OSM tag says 128 m', WD+'Q6410662', 'Single uncited figure. Not overridden.', 'disputed'),
 ('11 Diagonal Street', -26.204167, 28.035833, 82.0, 845, 75.0, 'roof', 'Wikipedia infobox: roof 75 m, antenna spire 80 m', 'https://en.wikipedia.org/wiki/11_Diagonal_Street', 'Built from several parts at 80 to 82 m.', 'disputed'),
]
NOTFOUND = [('Carlton Hotel', 119, WPL, 'Wikipedia list; no named outline in OSM, the three outlines at the site are tagged 30 to 34 m'),
            ('Agricultural Union Centre (Pretoria)', 110.0, CT+'agricultural-union-centre/4943', 'CTBUH; no outline with this name in OSM'),
            ('Poyntons Building (Pretoria)', 110.0, CT+'poytons-building/4953', 'CTBUH; no outline with this name in OSM'),
            ('Saambou Bank Building (Pretoria)', 102.0, CT+'saambou-bank-building/10006', 'CTBUH; 227 Thabo Sehume Street; no outline with this name in OSM'),
            ('Kruger Park (Pretoria)', 100.0, CT+'kruger-park/10008', 'CTBUH; no outline with this name in OSM')]
out_csv = []; land = []
for name, lat, lon, ph, pa, ref, kind, src, url, note, action in ROWS:
    x, y, o = near(lat, lon, 60)
    cand = sorted([b for b in o if abs(b['h']-ph) < 0.06], key=lambda b: abs(b['area']-pa))
    assert cand and abs(cand[0]['area']-pa) < 1.5 and (len(cand) == 1 or abs(cand[1]['area']-pa) > 1.5), (name, [(b['h'], round(b['area'])) for b in o][:8])
    b = cand[0]
    px, py = P.interior_point(b['ring'], b['holes'])
    assert P.inside(b['ring'], px, py)
    plat, plon = P.inv(px, py)
    # every record containing the chosen point
    _, _, o2 = near(plat, plon, 0.0)
    hits = sorted([(q['h'], round(q['area'])) for q in o2 if q['d'] == 0], reverse=True)
    out_csv.append(dict(name=name, lat=round(plat, 6), lon=round(plon, 6), game_x=round(px, 1), game_z=round(-py, 1), tile=b['key'],
                        pack_height_m=b['h'], pack_base_m=b['base'], pack_source=P.M['building_src'][b['src']], pack_type=b['kind'], footprint_m2=round(b['area']),
                        reference_height_m=ref, height_kind=kind, error_m=round(b['h']-ref, 1), error_pct=round(100*(b['h']-ref)/ref, 1),
                        status=action, footprints_at_point=len(hits), reference_source=src, url=url, note=note))
    if action == 'override':
        land.append(dict(name=name, lat=round(plat, 6), lon=round(plon, 6), height_m=ref, source=src, url=url, height_kind=kind,
                         pack_height_m=b['h'], pack_footprint_m2=round(b['area']), footprints_at_point=len(hits), note=note))
os.makedirs(PROJ+'/data/audit', exist_ok=True)
with open(PROJ+'/data/audit/landmark-heights.csv', 'w', newline='') as f:
    w = csv.DictWriter(f, fieldnames=list(out_csv[0])); w.writeheader(); w.writerows(out_csv)
    for n, h, u, why in NOTFOUND:
        w.writerow(dict(name=n, reference_height_m=h, status='not located', url=u, note=why))
json.dump(land, open(PROJ+'/public/map/landmarks.json', 'w'), indent=1, ensure_ascii=False)
A = json.load(open('anomalies.json'))
with open(PROJ+'/data/audit/height-anomalies.csv', 'w', newline='') as f:
    w = csv.DictWriter(f, fieldnames=['why', 'lat', 'lon', 'x', 'z', 'tile', 'height_m', 'base_m', 'src', 'type', 'area_m2', 'name']); w.writeheader()
    w.writerows(sorted(A, key=lambda o: (o['why'] == 'tagged height under 1.5 m', -o['height_m'])))
print('stamp', P.M['stamp'], '| landmarks', len(land), '| csv rows', len(out_csv)+len(NOTFOUND), '| anomalies', len(A))
for r in out_csv: print(f"{r['status']:9} {r['name'][:36]:36} pack {r['pack_height_m']:6.1f} ref {r['reference_height_m']:6.1f} err {r['error_m']:+6.1f} ({r['error_pct']:+5.1f}%) hits={r['footprints_at_point']} {r['lat']},{r['lon']}")
