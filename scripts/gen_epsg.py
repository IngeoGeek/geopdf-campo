#!/usr/bin/env python3
"""Genera src/core/epsg.json (catálogo EPSG para proj4js) y tests/epsg_vectors.json a partir de la base de PROJ."""
import json, math, re, sys, warnings
warnings.filterwarnings('ignore')
from pyproj import CRS, Transformer
from pyproj.database import query_crs_info
from pyproj.enums import PJType
from pyproj.transformer import TransformerGroup

WGS = CRS.from_epsg(4326)
cache = {}

def helmert_for(geod_code):
    """Mejor transformación Helmert de un datum a WGS 84, en convención 'position vector' (+towgs84)."""
    if geod_code in cache: return cache[geod_code]
    out = None
    try:
        base = CRS.from_epsg(geod_code)
        tg = TransformerGroup(base, WGS, always_xy=True, allow_ballpark=False)
        cand = []
        for t in tg.transformers:
            d = t.definition
            m = re.search(r'proj=helmert ([^|]*?)(?: step|$)', d)
            if d.count('proj=helmert') > 1 or 'grids=' in d or 'molobadekas' in d or 'drx' in d: continue
            if m:
                p = dict(re.findall(r'(\w+)=([-\d.eE+]+)', m.group(1)))
                v = [float(p.get(k, 0)) for k in ('x', 'y', 'z', 'rx', 'ry', 'rz', 's')]
                if 'coordinate_frame' in m.group(1): v[3:6] = [-q for q in v[3:6]]
            elif 'proj=noop' in d or 'proj=pipeline' not in d or 'axisswap' in d or d.strip().startswith('proj=unitconvert') or d.count(' step ') <= 2:
                v = [0.0] * 7
            else: continue
            a = t.area_of_use
            size = (a.east - a.west) * (a.north - a.south) if a and a.east > a.west else 1e3
            cand.append((t.accuracy if t.accuracy and t.accuracy > 0 else 50, -size, v))
        if cand:
            big = max(-c[1] for c in cand)
            wide = [c for c in cand if -c[1] >= 0.5 * big]
            wide.sort(key=lambda c: (c[0], c[1]))
            out = wide[0][2]
    except Exception as e:
        print('datum', geod_code, e, file=sys.stderr)
    cache[geod_code] = out
    return out

def fmt(v):
    v = [round(x, 5) for x in v]
    if not any(v[3:]): v = v[:3]
    return ','.join(('%g' % x) if abs(x) < 1e5 and round(x, 5) == float('%g' % x) else repr(x) for x in v)

rows, vec, skipped = [], [], 0
infos = query_crs_info(auth_name='EPSG', pj_types=[PJType.GEOGRAPHIC_2D_CRS, PJType.PROJECTED_CRS])
for inf in infos:
    if inf.deprecated: continue
    code = int(inf.code)
    try:
        c = CRS.from_epsg(code)
        g = c.geodetic_crs
        gcode = g.to_epsg() or None
        p4 = c.to_proj4()
        if not p4 or 'proj=ob_tran' in p4: skipped += 1; continue
        p4 = re.sub(r'\s*\+type=crs', '', p4).replace(' +no_defs', '')
        tw = helmert_for(gcode) if gcode else None
        if '+datum=WGS84' not in p4:
            p4 = re.sub(r'\+towgs84=\S+', '', p4)
            p4 = re.sub(r'\+datum=(\S+)', lambda m: '+ellps=' + {'NAD83': 'GRS80', 'NAD27': 'clrk66', 'potsdam': 'bessel', 'carthage': 'clrk80ign', 'hermannskogel': 'bessel', 'ire65': 'mod_airy', 'nzgd49': 'intl', 'OSGB36': 'airy', 'GGRS87': 'GRS80'}.get(m.group(1), 'WGS84'), p4)
            if tw is not None: p4 += ' +towgs84=' + fmt(tw)
        p4 = re.sub(r'\s+', ' ', p4).strip()
        a = inf.area_of_use
        if not a: skipped += 1; continue
        w, s, e, n = a.west, a.south, a.east, a.north
        cx = (w + e) / 2 if e >= w else ((w + e + 360) / 2 + 180) % 360 - 180
        cy = (s + n) / 2
        lon, lat = cx + min(0.8, abs(e - w) / 7 if e > w else .5), cy + min(0.6, (n - s) / 7)
        t = Transformer.from_crs(CRS.from_proj4('+proj=longlat +datum=WGS84 +no_defs'), CRS.from_proj4(p4 + ' +no_defs'), always_xy=True)
        x, y = t.transform(lon, lat)
        if not (math.isfinite(x) and math.isfinite(y)): skipped += 1; continue
        # diferencia con la definición oficial (información)
        rows.append([code, inf.name, 'g' if inf.type == PJType.GEOGRAPHIC_2D_CRS else 'p', p4, [round(v, 2) for v in (w, s, e, n)]])
        vec.append([code, lon, lat, x, y])
    except Exception as ex:
        skipped += 1
print(len(rows), 'sistemas,', skipped, 'omitidos', file=sys.stderr)
json.dump(rows, open('/tmp/epsg_raw.json', 'w'), ensure_ascii=False)
json.dump(vec, open('/tmp/epsg_vec.json', 'w'))
