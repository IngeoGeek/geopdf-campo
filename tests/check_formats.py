# Abre los archivos exportados con programas independientes (openpyxl, GDAL/OGR).
import sys, json, subprocess, zipfile, openpyxl
d=sys.argv[1]; wb=openpyxl.load_workbook(d+'/x.xlsx'); print('Excel:',wb.sheetnames); ws=wb['Puntos']; print([c.value for c in ws[2]]); print([c.value for c in wb['Estructurales'][2]]); print([c.value for c in wb['Mediciones'][2]]); print(ws['J2'].value, ws['J2'].number_format)
for f in ('/vsizip/'+d+'/x.zip/puntos.shp','/vsizip/'+d+'/x.zip/recorridos.shp','/vsizip/'+d+'/x.zip/mediciones_areas.shp',d+'/x.gpx',d+'/x.geojson','/vsizip/'+d+'/x.kmz/doc.kml'):
    r=subprocess.run(['ogrinfo','-ro','-al','-geom=SUMMARY',f],capture_output=True,text=True); o=r.stdout; print('==',f.split('/')[-1],'capas/entidades:',o.count('OGRFeature('),'| error:' ,r.stderr.strip()[:200]); print('\n'.join(l for l in o.splitlines() if any(k in l for k in ('NOMBRE (','PROJCRS','Extent','DIR_BUZ (','name (','nombre (')))[:900])
z=zipfile.ZipFile(d+'/x.kmz'); print('KMZ',z.namelist())
import xml.dom.minidom; xml.dom.minidom.parseString(z.read('doc.kml')); xml.dom.minidom.parse(d+'/x.gpx'); print(open(d+'/x.csv',encoding='utf-8-sig').read()[:260])
