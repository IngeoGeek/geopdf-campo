// proj4 + proyección «Colombia Urbano» (EPSG 1052), usada en los planos cartesianos locales del IGAC
// (Bucaramanga, Tunja, Bogotá…). proj4js no la trae.
import proj4 from 'proj4';

const colUrban = {
  names: ['col_urban', 'Colombia_Urban', 'Colombia Urban', 'IGAC_Plano_Cartesiano'],
  init() {
    this.long0 ??= this.longc; this.lat0 ??= this.latitude_of_center * Math.PI / 180;
    const es = this.es, sp = Math.sin(this.lat0), w = 1 - es * sp * sp;
    this.h0n = (this.h ?? this.height ?? this.elevation ?? this.projection_plane_origin_height ?? 0) / this.a; // proj4js guarda +h_0 en «h»
    const nu0 = 1 / Math.sqrt(w); this.r0 = (1 - es) / Math.pow(w, 1.5);
    this.cA = 1 + this.h0n / nu0; this.cB = Math.tan(this.lat0) / (2 * this.r0 * nu0);
    this.cC = 1 + this.h0n; this.cD = this.r0 * (1 + this.h0n / (1 - es));
  },
  forward(p) {
    const es = this.es, phi = p.y, lam = p.x - this.long0;
    const c = lam * Math.cos(phi) / Math.sqrt(1 - es * Math.sin(phi) ** 2);
    const sm = Math.sin(0.5 * (phi + this.lat0)), rm = (1 - es) / Math.pow(1 - es * sm * sm, 1.5);
    const g = 1 + this.h0n / rm;
    p.x = this.a * this.cA * c + this.x0;
    p.y = this.a * g * this.r0 * ((phi - this.lat0) + this.cB * c * c) + this.y0;
    return p;
  },
  inverse(p) {
    const es = this.es, x = (p.x - this.x0) / this.a, y = (p.y - this.y0) / this.a;
    const phi = this.lat0 + y / this.cD - this.cB * (x / this.cC) ** 2;
    p.x = this.long0 + x * Math.sqrt(1 - es * Math.sin(phi) ** 2) / (this.cC * Math.cos(phi)); p.y = phi;
    return p;
  },
};
proj4.Proj.projections.add(colUrban);
export default proj4;
