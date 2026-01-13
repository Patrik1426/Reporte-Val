// src/lib/api.ts
import { Project, ProjectStatus, Priority, Viability } from './mockData';

const API_URL = 'http://127.0.0.1:8000/api/obras/';

export async function fetchProjects(): Promise<Project[]> {
  try {
    const response = await fetch(API_URL);
    if (!response.ok) throw new Error('Error conectando con Django');
    
    const data = await response.json();
    
    // Si Django pagina los resultados (results), úsalos. Si es array directo, úsalo.
    const results = Array.isArray(data) ? data : data.results || [];

    return results.map((obra: any) => {
      // Presupuesto final según documentación: usar presupuesto_modificado si existe, sino anteproyecto_total
      const presupuestoFinal = Number(obra.presupuesto_final || obra.presupuesto_modificado || obra.anteproyecto_total || 0);
      
      // Beneficiarios: limpiar y multiplicar por 1000 si viene en miles (Col AK = poblacion_objetivo_num)
      // Si el valor original contiene "mil" o es un número pequeño (< 1000), multiplicar por 1000
      let beneficiarios = 0;
      if (obra.poblacion_objetivo_num) {
        const beneficiariosStr = String(obra.poblacion_objetivo_num).replace(/[^\d.]/g, '');
        const valor = parseFloat(beneficiariosStr);
        // Si el valor original contiene "mil" o es menor a 1000, asumimos que está en miles
        const contieneMil = String(obra.poblacion_objetivo_num || '').toLowerCase().includes('mil');
        beneficiarios = (contieneMil || valor < 1000) ? valor * 1000 : valor;
      } else if (obra.beneficiarios_directos) {
        const beneficiariosStr = String(obra.beneficiarios_directos).replace(/[^\d.]/g, '');
        beneficiarios = parseFloat(beneficiariosStr) || 0;
      }
      
      // Calcular estado basado en viabilidades y fechas (según documentación)
      const status = calculateStatus(
        obra.viabilidad_tecnica,
        obra.viabilidad_presupuestal,
        obra.viabilidad_juridica,
        obra.viabilidad_temporal,
        obra.viabilidad_administrativa,
        obra.riesgo_nivel_num || obra.riesgo_nivel,
        obra.fecha_inicio_prog,
        obra.fecha_termino_prog,
        obra.avance_fisico_pct
      );
      
      return {
        id: `OBRA-${obra.id}`, 
        
        nombre: obra.programa || 'Sin nombre',
        descripcion: obra.descripcion || obra.observaciones || 'Sin descripción',
        direccion: obra.area_responsable || 'Dirección General',
        responsable: obra.responsable_operativo || 'No asignado',
        
        // Presupuesto y ejecutado
        presupuesto: presupuestoFinal,
        ejecutado: Number(obra.monto_ejecutado || 0),
        avance: Number(obra.avance_fisico_pct || 0),
        
        // Mapeos
        status: status,
        prioridad: mapPriority(obra.urgencia_num, obra.urgencia),
        viabilidad: mapViability(obra.viabilidad_ejecucion_num),
        
        // Fechas
        fechaInicio: obra.fecha_inicio_prog || new Date().toISOString(),
        fechaFin: obra.fecha_termino_prog || new Date().toISOString(),
        
        // Datos adicionales para cálculos
        beneficiarios: Math.round(beneficiarios),
        ubicacion: obra.ubicacion_especifica || 'Múltiples ubicaciones',
        zona: 'multiple',
        // Objetivos: usar solucion_ofrece o beneficio_ciudadania (según documentación: "Impacto")
        objetivos: obra.solucion_ofrece 
          ? obra.solucion_ofrece.split('\n').filter((o: string) => o.trim())
          : obra.beneficio_ciudadania 
            ? [obra.beneficio_ciudadania]
            : [],
        // Riesgos: usar problemas_identificados
        riesgos: obra.problemas_identificados
          ? obra.problemas_identificados.split('\n').filter((r: string) => r.trim())
          : [],
        // Indicadores técnicos: crear desde avance físico y financiero (según documentación: "Técnico")
        indicadores: [
          {
            nombre: 'Avance Físico',
            actual: Number(obra.avance_fisico_pct || 0),
            meta: 100,
            unidad: '%'
          },
          {
            nombre: 'Avance Financiero',
            actual: Number(obra.avance_financiero_pct || 0),
            meta: 100,
            unidad: '%'
          }
        ],
        
        // Campos adicionales para viabilidades
        viabilidades: {
          tecnica: obra.viabilidad_tecnica,
          presupuestal: obra.viabilidad_presupuestal,
          juridica: obra.viabilidad_juridica,
          temporal: obra.viabilidad_temporal,
          administrativa: obra.viabilidad_administrativa
        },
        riesgoNivel: obra.riesgo_nivel_num || obra.riesgo_nivel || 1
      };
    });
  } catch (error) {
    console.error("Fallo al cargar proyectos:", error);
    return [];
  }
}

// Función para calcular estado según documentación (basado en viabilidades y fechas)
function calculateStatus(
  viabilidadTecnica: string | null | undefined,
  viabilidadPresupuestal: string | null | undefined,
  viabilidadJuridica: string | null | undefined,
  viabilidadTemporal: string | null | undefined,
  viabilidadAdministrativa: string | null | undefined,
  riesgoNivel: number | null | undefined,
  fechaInicio: string | null | undefined,
  fechaFin: string | null | undefined,
  avanceFisico: number | null | undefined
): ProjectStatus {
  const viabilidades = [
    viabilidadTecnica,
    viabilidadPresupuestal,
    viabilidadJuridica,
    viabilidadTemporal,
    viabilidadAdministrativa
  ].map(v => (v || '').toUpperCase());
  
  const todasVerde = viabilidades.every(v => v === 'VERDE');
  const algunaAmarillo = viabilidades.some(v => v === 'AMARILLO');
  const algunaRojo = viabilidades.some(v => v === 'ROJO');
  
  const ahora = new Date();
  let inicio: Date | null = null;
  let fin: Date | null = null;
  
  try {
    if (fechaInicio) {
      inicio = new Date(fechaInicio);
      if (isNaN(inicio.getTime())) inicio = null;
    }
  } catch {
    inicio = null;
  }
  
  try {
    if (fechaFin) {
      fin = new Date(fechaFin);
      if (isNaN(fin.getTime())) fin = null;
    }
  } catch {
    fin = null;
  }
  
  const esFuturo = inicio && inicio > ahora;
  const estaCompletado = fin && fin < ahora && (avanceFisico || 0) >= 100;
  
  // En Riesgo: al menos una viabilidad en rojo o riesgo > 3
  if (algunaRojo || (riesgoNivel && riesgoNivel > 3)) {
    return 'en_riesgo';
  }
  
  // Completado: todas verdes y fecha fin pasada con avance 100%
  if (todasVerde && estaCompletado) {
    return 'completado';
  }
  
  // Ejecución: todas verdes y fechas válidas
  if (todasVerde && inicio && fin && !esFuturo) {
    return 'en_ejecucion';
  }
  
  // Retraso: alguna amarilla o riesgo 1-3
  if (algunaAmarillo || (riesgoNivel && riesgoNivel >= 1 && riesgoNivel <= 3)) {
    return 'retrasado';
  }
  
  // Planificado: fechas futuras
  if (esFuturo) {
    return 'planificado';
  }
  
  // Default
  return 'planificado';
}

// Función legacy (mantenida por compatibilidad)
function mapStatus(semaforo: string): ProjectStatus {
  const s = (semaforo || '').toUpperCase();
  if (s === 'ROJO') return 'en_riesgo';
  if (s === 'AMARILLO') return 'retrasado';
  if (s === 'VERDE') return 'en_ejecucion';
  if (s === 'AZUL' || s === 'COMPLETADO') return 'completado';
  return 'planificado';
}

function mapPriority(valNum: number, valStr: string): Priority {
  let num = valNum;
  if (!num && valStr) {
    const match = valStr.match(/\d+/);
    if (match) num = parseInt(match[0]);
  }
  
  if (num >= 5) return 'critica';
  if (num === 4) return 'alta';
  if (num === 3) return 'media';
  return 'baja';
}

function mapViability(num: number): Viability {
  if (num >= 4) return 'alta';
  if (num === 3) return 'media';
  return 'baja';
}