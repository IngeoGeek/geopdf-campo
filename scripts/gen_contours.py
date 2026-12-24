#!/usr/bin/env python3
"""Curvas de nivel (relieve ficticio) como fondo SVG para la cabecera y la portada."""
from osgeo import ogr, gdal
import sys
d=gdal.Open('/home/claude/lab/plan/dem.tif'); gt=d.GetGeoTransform(); W,H=d.RasterXSize*gt[1],d.RasterYSize*-gt[5]
m=ogr.GetDriverByName('Memory').CreateDataSource('m'); l=m.CreateLayer('c',None,ogr.wkbLineString); l.CreateField(ogr.FieldDefn('id',ogr.OFTInteger)); l.CreateField(ogr.FieldDefn('z',ogr.OFTReal)); gdal.ContourGenerate(d.GetRasterBand(1),25,0,[],0,0,l,0,1)
thin,thick=[],[]; S=1200/W
for f in l:
    g=f.GetGeometryRef().Simplify(9); p=g.GetPoints()
    if not p or len(p)<4 or g.Length()<450: continue
    q=[((x-gt[0])*S,(gt[3]-y)*S) for x,y in (a[:2] for a in p)]; s='M%.0f %.0f'%q[0]; x0,y0=round(q[0][0]),round(q[0][1])
    for x,y in q[1:]:
        x,y=round(x),round(y)
        if (x,y)!=(x0,y0): s+='l%d %d'%(x-x0,y-y0); x0,y0=x,y
    (thick if round(f.GetField('z'))%100==0 else thin).append(s)
svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 %d" fill="none" stroke="#7FD0D4" stroke-linejoin="round"><path stroke-width="1" opacity=".62" d="%s"/><path stroke-width="2" d="%s"/></svg>'%(H*S,''.join(thin),''.join(thick))
open(sys.argv[1],'w').write(svg); print(len(svg),'bytes',len(thin)+len(thick),'curvas')
