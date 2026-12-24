// Clases de punto: nombre, color e icono.
export const TYPES = [
  { id: 'punto', name: 'Punto', color: '#0B6E78', icon: 'pin' },
  { id: 'afloramiento', name: 'Afloramiento', color: '#8A5A2B', icon: 'mountain' },
  { id: 'estructural', name: 'Dato estructural', color: '#10222B', icon: 'plane' },
  { id: 'muestra', name: 'Muestra', color: '#6B3FA0', icon: 'sample' },
  { id: 'bocamina', name: 'Bocamina', color: '#1F2A30', icon: 'pick' },
  { id: 'mojon', name: 'Mojón o vértice', color: '#B5126F', icon: 'stake' },
  { id: 'agua', name: 'Agua', color: '#1769B0', icon: 'drop' },
  { id: 'inestabilidad', name: 'Inestabilidad', color: '#C2410C', icon: 'warn' },
  { id: 'obra', name: 'Obra o infraestructura', color: '#5B6470', icon: 'bolt' },
  { id: 'vivienda', name: 'Vivienda', color: '#A16207', icon: 'house' },
  { id: 'biotico', name: 'Flora o fauna', color: '#2E7D32', icon: 'leaf' },
  { id: 'foto', name: 'Foto', color: '#334155', icon: 'camera' },
];
export const typeOf = (id) => TYPES.find((t) => t.id === id) || TYPES[0];
export const STRUCT = ['Estratificación', 'Diaclasa', 'Falla', 'Foliación', 'Contacto', 'Manto de carbón', 'Clivaje', 'Talud', 'Otro'];
export const STRUCT_LINE = ['Estría', 'Eje de pliegue', 'Lineación', 'Otro'];
