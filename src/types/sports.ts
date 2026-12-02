export interface EquipoMaestro {
  id: string;
  nombre: string;
  club: string;
  escudo: string;
  web: string;
  descripcion: string;
  provincia: string;
  localidad: string;
  cp: string;
  direccion: string;
  instalacion: string;
  latitud: number | null;
  longitud: number | null;
  activo: boolean;
  name_short?: string;
  clubId?: string;
  teamId_actual?: string;
  teamIds_historicos?: string[];
  alias?: string[];
}

export interface MaestrosData {
  version: number;
  equipos: EquipoMaestro[];
}

export interface TemporadaIndexItem {
  id: string;
  nombre: string;
  ruta: string;
  cerrada?: boolean;
  generado?: string;
}

export interface DatosIndex {
  schemaVersion: number;
  actualizado?: string;
  maestros: {
    ruta: string;
    version: number;
  };
  temporadaActual: string;
  temporadas: TemporadaIndexItem[];
}

export interface Liga {
  id: string;
  nombre: string;
  categoriaId?: string | number;
  zona?: string;
}

export interface ResultadoEstructurado {
  local: number;
  visitante: number;
  nota?: string;
  desempate?: string;
  ganadorDesempate?: 'local' | 'visitante';
  [key: string]: unknown;
}

export type PartidoResultado = string | ResultadoEstructurado | null;

export interface PartidoRaw {
  id: string;
  fecha: string | null;
  hora?: string | null;
  ligaId: string;
  localId: string | null;
  visitanteId: string | null;
  resultado?: PartidoResultado;
  estado?: string;
  jornada?: number | string;
  fase?: string;
  grupo?: string;
  sede?: string;
  localLogo?: string;
  visitanteLogo?: string;
  localNombre?: string;
  visitanteNombre?: string;
  [key: string]: unknown;
}

export interface TemporadaData {
  schemaVersion: number;
  temporada: string;
  generado: string;
  ligas: Liga[];
  partidos: PartidoRaw[];
}

export interface EquipoResuelto {
  id: string;
  nombre: string;
  club: string;
  escudo: string;
  localidad: string;
  provincia: string;
  instalacion: string;
  direccion: string;
  name_short: string;
  activo: boolean;
  isOrphan: boolean;
  searchText: string;
}

export interface PartidoEnriquecido {
  raw: PartidoRaw;
  id: string;
  fecha: string | null;
  hora: string | null;
  ligaId: string;
  ligaNombre: string;
  local: EquipoResuelto;
  visitante: EquipoResuelto;
  resultado: PartidoResultado;
  estado: string;
  jornada?: number | string;
  sede: string;
  tieneResultado: boolean;
}

export type VistaTab = 'proximos' | 'resultados' | 'calendarios';
export type ModoFiltro = 'familia' | 'equipo';
export type CondicionFiltro = 'todos' | 'local' | 'visitante';
export type PlazoFiltro = 'semana_y_proximos' | 'esta_semana' | 'toda' | 'personalizado';

export interface FiltrosEstado {
  busqueda: string;
  modo: ModoFiltro;
  club: string;
  equipoId: string;
  ligaId: string;
  condicion: CondicionFiltro;
  plazo: PlazoFiltro;
  fechaDesde: string;
  fechaHasta: string;
  incluirHistoricos: boolean;
}

export interface StoredRecord<T> {
  key: string;
  data: T;
  fetchedAt: number;
}
