import { StageDefinition, UserAccount, ProductionOrder, ProcessStageId } from '../types';
import { DEFAULT_ROLE_PERMISSIONS } from '../utils/permissions';

export const PRINTING_STAGES: StageDefinition[] = [
  {
    id: 'printing',
    name: 'Impresión',
    shortName: 'Impresión',
    icon: 'Printer',
    description: 'Tiraje en máquina offset plana (Komori offset, GTO offset) con control de densidad.',
    defaultMachines: [
      'Komori offset',
      'GTO offset'
    ]
  },
  {
    id: 'laminating',
    name: 'Plastificado',
    shortName: 'Plastificado',
    icon: 'Sparkles',
    description: 'Plastificado mate, brillante o soft-touch térmico/adhesivo.',
    defaultMachines: ['Plastificadora']
  },
  {
    id: 'uv_sectorizado',
    name: 'UV Sectorizado',
    shortName: 'UV Sectorizado',
    icon: 'Sun',
    description: 'Barniz UV sectorizado serigráfico o digital con reserva.',
    defaultMachines: ['Serigrafia UV 1', 'Serigrafia UV 2']
  },
  {
    id: 'repujado',
    name: 'Repujado',
    shortName: 'Repujado',
    icon: 'Stamp',
    description: 'Repujado en relieve, golpe seco o bajo relieve.',
    defaultMachines: ['Prensa de Repujado']
  },
  {
    id: 'mounting',
    name: 'Contraplacado',
    shortName: 'Contraplacado',
    icon: 'Layers',
    description: 'Montaje y contraplacado sobre cartulina, microcorrugado o cartón gris.',
    defaultMachines: ['Mesa de Contraplacado']
  },
  {
    id: 'sheet_inspection',
    name: 'Revisión de Pliegos',
    shortName: 'Revisión Pliegos',
    icon: 'Eye',
    description: 'Revisión pliego por pliego, descarte de merma, control de calce y secado.',
    defaultMachines: ['Mesa de Inspección']
  },
  {
    id: 'corte',
    name: 'Corte',
    shortName: 'Corte',
    icon: 'Scissors',
    description: 'Corte y refilado en guillotina lineal.',
    defaultMachines: ['Guillotina']
  },
  {
    id: 'troquelado',
    name: 'Troquelado',
    shortName: 'Troquelado',
    icon: 'Box',
    description: 'Troquelado con matriz, semicorte, hendido y descarte.',
    defaultMachines: ['Troqueladora 1', 'Troqueladora 2']
  },
  {
    id: 'quality',
    name: 'Control de Calidad',
    shortName: 'Calidad',
    icon: 'CheckCircle2',
    description: 'Inspección final de calidad, verificación de armado y conteo exacto.',
    defaultMachines: ['Mesa de Control QC']
  },
  {
    id: 'dispatch',
    name: 'Empaque & Despacho',
    shortName: 'Despacho',
    icon: 'Truck',
    description: 'Embalaje en cajas rotuladas, fajado y despacho de la orden.',
    defaultMachines: ['Zona de Despacho Logístico']
  }
];

export const FINISHING_STAGES: StageDefinition[] = PRINTING_STAGES.filter((s) => s.id !== 'printing');

export const MACHINE_OPERATOR_MAP: Record<string, string> = {
  'Guillotina': 'Hector',
  'Troqueladora 1': 'Miguel',
  'Troqueladora 2': 'Severino',
  'Komori offset': 'Serapio',
  'GTO offset': 'Marcelo',
  'Serigrafia UV 1': 'Eusebio',
  'Serigrafia UV 2': 'Joel',
  'Plastificadora': 'Arnaldo',
  'Prensa de Repujado': 'Carlos',
  'Mesa de Contraplacado': 'Juan'
};

export const INITIAL_USERS: UserAccount[] = [
  // Equipo Administrativo y Jefaturas
  {
    id: 'u-claudia',
    username: 'claudia',
    fullName: 'Claudia',
    role: 'admin',
    roleTitle: 'Adm. Producción',
    stationSpecialty: 'all',
    permissions: { ...DEFAULT_ROLE_PERMISSIONS['Adm. Producción'] },
    passwordHash: 'claudia123',
    pin: '1234',
    avatarBg: 'bg-rose-600'
  },
  {
    id: 'u-maximo',
    username: 'maximo',
    fullName: 'Maximo',
    role: 'admin',
    roleTitle: 'Jefe de Planta',
    stationSpecialty: 'all',
    permissions: { ...DEFAULT_ROLE_PERMISSIONS['Jefe de Planta'] },
    passwordHash: 'maximo123',
    pin: '2222',
    avatarBg: 'bg-amber-600'
  },
  {
    id: 'u-christian',
    username: 'christian',
    fullName: 'Christian',
    role: 'admin',
    roleTitle: 'Ventas',
    stationSpecialty: 'all',
    permissions: { ...DEFAULT_ROLE_PERMISSIONS['Ventas'] },
    passwordHash: 'christian123',
    pin: '3333',
    avatarBg: 'bg-cyan-600'
  },
  {
    id: 'u-fernando',
    username: 'fernando',
    fullName: 'Fernando',
    role: 'admin',
    roleTitle: 'Gerente',
    stationSpecialty: 'all',
    permissions: { ...DEFAULT_ROLE_PERMISSIONS['Gerente'] },
    passwordHash: 'fernando123',
    pin: '4444',
    avatarBg: 'bg-indigo-600'
  },

  // Operarios y sus Máquinas Asignadas (Acceso diferenciado a su estación)
  {
    id: 'u-hector',
    username: 'hector',
    fullName: 'Hector',
    role: 'operator',
    roleTitle: 'Guillotina',
    stationSpecialty: 'corte',
    permissions: { ...DEFAULT_ROLE_PERMISSIONS['Operario'], allowedStages: ['corte'] },
    passwordHash: 'hector123',
    pin: '1001',
    avatarBg: 'bg-emerald-600'
  },
  {
    id: 'u-miguel',
    username: 'miguel',
    fullName: 'Miguel',
    role: 'operator',
    roleTitle: 'Troqueladora 1',
    stationSpecialty: 'troquelado',
    permissions: { ...DEFAULT_ROLE_PERMISSIONS['Operario'], allowedStages: ['troquelado'] },
    passwordHash: 'miguel123',
    pin: '1002',
    avatarBg: 'bg-teal-600'
  },
  {
    id: 'u-severino',
    username: 'severino',
    fullName: 'Severino',
    role: 'operator',
    roleTitle: 'Troqueladora 2',
    stationSpecialty: 'troquelado',
    permissions: { ...DEFAULT_ROLE_PERMISSIONS['Operario'], allowedStages: ['troquelado'] },
    passwordHash: 'severino123',
    pin: '1003',
    avatarBg: 'bg-cyan-700'
  },
  {
    id: 'u-serapio',
    username: 'serapio',
    fullName: 'Serapio',
    role: 'operator',
    roleTitle: 'Komori offset',
    stationSpecialty: 'printing',
    permissions: { ...DEFAULT_ROLE_PERMISSIONS['Operario'], allowedStages: ['printing'] },
    passwordHash: 'serapio123',
    pin: '1004',
    avatarBg: 'bg-blue-600'
  },
  {
    id: 'u-marcelo',
    username: 'marcelo',
    fullName: 'Marcelo',
    role: 'operator',
    roleTitle: 'GTO offset',
    stationSpecialty: 'printing',
    permissions: { ...DEFAULT_ROLE_PERMISSIONS['Operario'], allowedStages: ['printing'] },
    passwordHash: 'marcelo123',
    pin: '1005',
    avatarBg: 'bg-indigo-700'
  },
  {
    id: 'u-eusebio',
    username: 'eusebio',
    fullName: 'Eusebio',
    role: 'operator',
    roleTitle: 'Serigrafia UV 1',
    stationSpecialty: 'uv_sectorizado',
    permissions: { ...DEFAULT_ROLE_PERMISSIONS['Operario'], allowedStages: ['uv_sectorizado'] },
    passwordHash: 'eusebio123',
    pin: '1006',
    avatarBg: 'bg-purple-600'
  },
  {
    id: 'u-joel',
    username: 'joel',
    fullName: 'Joel',
    role: 'operator',
    roleTitle: 'Serigrafia UV 2',
    stationSpecialty: 'uv_sectorizado',
    permissions: { ...DEFAULT_ROLE_PERMISSIONS['Operario'], allowedStages: ['uv_sectorizado'] },
    passwordHash: 'joel123',
    pin: '1007',
    avatarBg: 'bg-fuchsia-600'
  },
  {
    id: 'u-arnaldo',
    username: 'arnaldo',
    fullName: 'Arnaldo',
    role: 'operator',
    roleTitle: 'Plastificadora',
    stationSpecialty: 'laminating',
    permissions: { ...DEFAULT_ROLE_PERMISSIONS['Operario'], allowedStages: ['laminating'] },
    passwordHash: 'arnaldo123',
    pin: '1008',
    avatarBg: 'bg-amber-600'
  }
];

export const DEFAULT_FINISHING_PRESETS: Record<string, Record<string, { required: boolean; type: string; instructions: string }>> = {
  'Packaging / Cajas': {
    laminating: { required: true, type: 'Polipropileno Mate 28μ Térmico', instructions: 'Laminado mate 1 cara térmico' },
    uv_sectorizado: { required: false, type: 'No aplica', instructions: 'Sin barniz UV' },
    repujado: { required: true, type: 'Relieve Braille medicinal', instructions: 'Control estricto de altura Braille' },
    mounting: { required: false, type: 'No aplica', instructions: 'No requiere contraplacado' },
    sheet_inspection: { required: true, type: 'Control 100% repinte y densidad', instructions: 'Verificar secado antes de troquel' },
    corte: { required: false, type: 'No aplica', instructions: 'Pasa directo a troquel' },
    troquelado: { required: true, type: 'Troquel con matriz y hendido', instructions: 'Montar matriz de caja con hendido limpio' },
    quality: { required: true, type: 'Inspección QC y armado', instructions: 'Prueba de armado y verificación dimensional' },
    dispatch: { required: true, type: 'Cajas de 500 estuches rotuladas', instructions: 'Embalaje con etiqueta de lote' }
  },
  'Libros/Catálogos': {
    laminating: { required: true, type: 'Mate Soft-Touch en tapas', instructions: 'Plastificado mate tacto terciopelo' },
    uv_sectorizado: { required: true, type: 'UV Sectorizado en título', instructions: 'Brillo selectivo en portada' },
    repujado: { required: false, type: 'No aplica', instructions: 'Sin relieve' },
    mounting: { required: false, type: 'No aplica', instructions: 'Interiores directos' },
    sheet_inspection: { required: true, type: 'Revisión de pliegos y cuadernillos', instructions: 'Control de secuencia de páginas' },
    corte: { required: true, type: 'Corte trilateral en Guillotina', instructions: 'Corte limpio a formato cerrado 21x28 cm' },
    troquelado: { required: false, type: 'No aplica', instructions: 'Corte recto sin matriz' },
    quality: { required: true, type: 'Inspección de lomo y cuadre', instructions: 'Verificar apertura a 180 grados' },
    dispatch: { required: true, type: 'Termoencogido en paquetes de 20', instructions: 'Protección con film retráctil' }
  },
  'Etiquetas': {
    laminating: { required: true, type: 'BOPP Brillante impermeable', instructions: 'Protección para frío y humedad' },
    uv_sectorizado: { required: false, type: 'No aplica', instructions: 'Sin UV' },
    repujado: { required: false, type: 'No aplica', instructions: 'Sin relieve' },
    mounting: { required: false, type: 'No aplica', instructions: 'Soporte autoadhesivo continuo' },
    sheet_inspection: { required: true, type: 'Cámara estroboscópica', instructions: 'Control continuo en bobina' },
    corte: { required: true, type: 'Refilado en guillotina', instructions: 'Corte perimetral a medida' },
    troquelado: { required: true, type: 'Medio corte troquel cilíndrico', instructions: 'Corte superficial sin tocar papel soporte' },
    quality: { required: true, type: 'Prueba de desprendimiento y adhesión en hielo', instructions: 'Verificar tack inicial' },
    dispatch: { required: true, type: 'Bobinas de 2,000 uds en cono 76mm', instructions: 'Embalaje en cajas con separadores' }
  },
  'Papelería Comercial': {
    laminating: { required: false, type: 'No aplica', instructions: 'Papel bond sin plastificar' },
    uv_sectorizado: { required: false, type: 'No aplica', instructions: 'Sin UV' },
    repujado: { required: false, type: 'No aplica', instructions: 'Sin repujado' },
    mounting: { required: false, type: 'No aplica', instructions: 'Papelería simple' },
    sheet_inspection: { required: true, type: 'Revisión por muestreo AQL', instructions: 'Control de registro y limpieza' },
    corte: { required: true, type: 'Corte final en guillotina', instructions: 'Refilado exacto a formato A4 / carta' },
    troquelado: { required: false, type: 'No aplica', instructions: 'Corte recto sin matriz' },
    quality: { required: true, type: 'Control de cuadre y conteo', instructions: 'Verificar empaque por millar' },
    dispatch: { required: true, type: 'Cajas de 1,000 unidades membretadas', instructions: 'Rotulado con membrete cliente' }
  }
};

export const createDefaultStages = () => {
  return PRINTING_STAGES.map((s) => ({
    id: s.id,
    name: s.name,
    status: 'pending' as const,
    machine: s.defaultMachines[0],
    required: true
  }));
};

export const INITIAL_ORDERS: ProductionOrder[] = [
  {
    id: 'OP-2026-0182',
    purchaseOrder: 'OC-450120',
    itemCode: 'EST-120-BRAILLE',
    client: 'Laboratorios Farmasur S.A.',
    jobName: 'Estuches Jarabe Bronquial 120ml con Braille',
    productType: 'Packaging / Cajas',
    quantity: 25,
    sheetsInRun: 6.25,
    paper: 'Cartulina Maule Calibre 18 (320g)',
    inkColors: '5/0 CMYK + Pantone 300C + Barniz UV',
    priority: 'urgente',
    priorityMode: 'auto',
    entryDate: '2026-10-20T08:00:00Z',
    deliveryDate: '2026-10-24T06:00:00Z',
    status: 'en_proceso',
    currentStageId: 'printing',
    specialInstructions: 'Importante: Troquel con relieve Braille obligatorio según norma técnica. Control de densidad estricto en azul pantone.',
    finishingDetails: 'Plastificado mate 28μ + Matriz relieve Braille medicinal + Empaque en cajas de 500 uds.',
    mermaTotal: 80,
    unitPrice: 250,
    totalPrice: 6250,
    currency: '$',
    stages: [
      {
        id: 'printing',
        name: 'Impresión',
        status: 'in_progress',
        startedAt: '2026-10-23T08:00:00Z',
        operatorName: 'Serapio',
        machine: 'Komori offset',
        timerIsRunning: true,
        timerElapsedSeconds: 1420,
        producedQuantity: 9500,
        scrapQuantity: 80,
        notes: 'Tiraje en máquina en marcha. Densidad de tinta calibrada.'
      },
      {
        id: 'laminating',
        name: 'Plastificado',
        status: 'pending',
        machine: 'Plastificadora',
        operatorName: 'Arnaldo',
        required: true,
        customFinishingDetail: 'Polipropileno Mate 28 micras (1 cara térmica)',
        notes: 'Temperatura 115°C, presión 4.2 bar, refilar al borde.'
      },
      {
        id: 'uv_sectorizado',
        name: 'UV Sectorizado',
        status: 'pending',
        machine: 'Serigrafia UV 1',
        required: false,
        customFinishingDetail: 'No aplica',
        notes: 'Sin barniz UV sectorizado.'
      },
      {
        id: 'repujado',
        name: 'Repujado',
        status: 'pending',
        machine: 'Prensa de Repujado',
        required: true,
        customFinishingDetail: 'Relieve Braille medicinal obligatorio',
        notes: 'Verificar altura de puntos Braille con micrómetro según norma sanitaria.'
      },
      {
        id: 'mounting',
        name: 'Contraplacado',
        status: 'pending',
        machine: 'Mesa de Contraplacado',
        required: false,
        customFinishingDetail: 'No aplica para este producto',
        notes: 'Pasa directo a inspección de pliegos.'
      },
      {
        id: 'sheet_inspection',
        name: 'Revisión de Pliegos',
        status: 'pending',
        machine: 'Mesa de Inspección',
        required: true,
        customFinishingDetail: '100% control de repinte y densidad Pantone 300C',
        notes: 'Verificar secado completo antes de ingresar a troqueladora.'
      },
      {
        id: 'corte',
        name: 'Corte',
        status: 'pending',
        machine: 'Guillotina',
        required: false,
        customFinishingDetail: 'No aplica',
        notes: 'Pasa directo a troquelado.'
      },
      {
        id: 'troquelado',
        name: 'Troquelado',
        status: 'pending',
        machine: 'Troqueladora 1',
        operatorName: 'Miguel',
        required: true,
        customFinishingDetail: 'Matriz especial con relieve Braille obligatorio (Cuchilla 23.8mm)',
        notes: 'Verificar altura de puntos Braille con micrómetro según norma sanitaria.'
      },
      {
        id: 'quality',
        name: 'Control de Calidad',
        status: 'pending',
        machine: 'Mesa de Control QC',
        required: true,
        customFinishingDetail: 'Inspección espectrofotométrica y legibilidad táctil de Braille',
        notes: 'Prueba de armado automático en línea.'
      },
      {
        id: 'dispatch',
        name: 'Empaque & Despacho',
        status: 'pending',
        machine: 'Zona de Despacho Logístico',
        required: true,
        customFinishingDetail: 'Cajas de 500 estuches planos con etiqueta de trazabilidad',
        notes: 'Flejado en palet europeo estándar.'
      }
    ],
    history: [
      {
        id: 'h-1',
        timestamp: '2026-10-20T08:00:00Z',
        userName: 'Claudia',
        userRole: 'admin',
        action: 'Creó orden de producción con prioridad URGENTE'
      },
      {
        id: 'h-2',
        timestamp: '2026-10-23T08:00:00Z',
        userName: 'Serapio',
        userRole: 'operator',
        action: 'Inició cronómetro de tiraje en Komori offset',
        stageId: 'printing'
      }
    ],
    createdAt: '2026-10-20T08:00:00Z',
    updatedAt: '2026-10-23T08:00:00Z'
  },
  {
    id: 'OP-2026-0183',
    purchaseOrder: 'OC-2026-089',
    itemCode: 'CAT-ART-96P',
    client: 'Editorial Nuevo Siglo',
    jobName: 'Catálogo de Arte Contemporáneo 96 págs + Tapas',
    productType: 'Libros/Catálogos',
    quantity: 3,
    sheetsInRun: 1.5,
    paper: 'Interiores Couché 130g Mate / Tapas Cartulina 300g Brillo',
    inkColors: '4/4 CMYK Interiores + Tapas 4/0 + Polipropileno Mate',
    priority: 'alta',
    entryDate: '2026-10-19T10:00:00Z',
    deliveryDate: '2026-10-25T14:00:00Z',
    status: 'en_proceso',
    currentStageId: 'laminating',
    specialInstructions: 'Laminado mate soft-touch en portada con barniz UV serigráfico en título.',
    mermaTotal: 45,
    unitPrice: 1600,
    totalPrice: 4800,
    currency: '$',
    stages: [
      {
        id: 'printing',
        name: 'Impresión',
        status: 'completed',
        startedAt: '2026-10-21T09:00:00Z',
        completedAt: '2026-10-22T16:00:00Z',
        operatorName: 'Serapio',
        machine: 'Komori offset',
        timerElapsedSeconds: 4320,
        timerIsRunning: false,
        producedQuantity: 3000,
        scrapQuantity: 45,
        notes: 'Impresión completada y pliegos secados correctamente.'
      },
      {
        id: 'laminating',
        name: 'Plastificado',
        status: 'in_progress',
        startedAt: '2026-10-23T07:30:00Z',
        operatorName: 'Arnaldo',
        machine: 'Plastificadora',
        required: true,
        customFinishingDetail: 'Mate Soft-Touch en tapas + Barniz UV serigráfico',
        notes: 'Plastificado mate tacto terciopelo en marcha.'
      },
      {
        id: 'uv_sectorizado',
        name: 'UV Sectorizado',
        status: 'pending',
        machine: 'Serigrafia UV 1',
        operatorName: 'Eusebio',
        required: true,
        customFinishingDetail: 'UV Sectorizado en título de portada',
        notes: 'Brillo selectivo serigráfico sobre logotipo.'
      },
      {
        id: 'repujado',
        name: 'Repujado',
        status: 'pending',
        machine: 'Prensa de Repujado',
        required: false,
        customFinishingDetail: 'No aplica',
        notes: 'Sin repujado.'
      },
      {
        id: 'mounting',
        name: 'Contraplacado',
        status: 'pending',
        machine: 'Mesa de Contraplacado',
        required: false,
        customFinishingDetail: 'No aplica para este catálogo',
        notes: 'Pasa directo a revisión.'
      },
      {
        id: 'sheet_inspection',
        name: 'Revisión de Pliegos',
        status: 'pending',
        machine: 'Mesa de Inspección',
        required: true,
        customFinishingDetail: 'Revisión hoja por hoja de cuadernillos interiores',
        notes: 'Verificar alce de páginas correlativas.'
      },
      {
        id: 'corte',
        name: 'Corte',
        status: 'pending',
        machine: 'Guillotina',
        operatorName: 'Hector',
        required: true,
        customFinishingDetail: 'Corte trilateral de precisión 21 x 28 cm cerrado',
        notes: 'Corte limpio con cuchilla de carburo afilada.'
      },
      {
        id: 'troquelado',
        name: 'Troquelado',
        status: 'pending',
        machine: 'Troqueladora 1',
        required: false,
        customFinishingDetail: 'No aplica',
        notes: 'Corte recto sin matriz.'
      },
      {
        id: 'quality',
        name: 'Control de Calidad',
        status: 'pending',
        machine: 'Mesa de Control QC',
        required: true,
        customFinishingDetail: 'Inspección de lomo y cuadre de tapas 180°',
        notes: 'Control de adherencia del encolado PUR.'
      },
      {
        id: 'dispatch',
        name: 'Empaque & Despacho',
        status: 'pending',
        machine: 'Zona de Despacho Logístico',
        required: true,
        customFinishingDetail: 'Termoencogido en paquetes de 20 catálogos',
        notes: 'Protección en film retráctil transparente.'
      }
    ],
    history: [
      {
        id: 'h-21',
        timestamp: '2026-10-19T10:00:00Z',
        userName: 'Claudia',
        userRole: 'admin',
        action: 'Ingresó orden de producción'
      },
      {
        id: 'h-22',
        timestamp: '2026-10-22T16:00:00Z',
        userName: 'Serapio',
        userRole: 'operator',
        action: 'Completó etapa de Impresión en Komori offset'
      }
    ],
    createdAt: '2026-10-19T10:00:00Z',
    updatedAt: '2026-10-23T07:30:00Z'
  },
  {
    id: 'OP-2026-0184',
    purchaseOrder: 'OC-77410',
    itemCode: 'ETQ-IPA-330',
    client: 'Cervecería Patagónica',
    jobName: 'Etiquetas Cerveza IPA 330ml Autoadhesivas',
    productType: 'Etiquetas',
    quantity: 80,
    sheetsInRun: 4,
    paper: 'BOPP Blanco Perlado Autoadhesivo Especial Frío',
    inkColors: '6 Colores CMYK + Oro Metálico + Blanco Fondeo',
    priority: 'alta',
    entryDate: '2026-10-21T07:30:00Z',
    deliveryDate: '2026-10-26T18:00:00Z',
    status: 'en_proceso',
    currentStageId: 'printing',
    specialInstructions: 'Bobinado interior sentido antihorario. Diámetro cono 76mm. Adhesivo apto para inmersión en hielo.',
    mermaTotal: 0,
    unitPrice: 50,
    totalPrice: 4000,
    currency: '$',
    stages: [
      {
        id: 'printing',
        name: 'Impresión',
        status: 'in_progress',
        startedAt: '2026-10-23T09:00:00Z',
        operatorName: 'Marcelo',
        machine: 'GTO offset',
        timerIsRunning: true,
        timerElapsedSeconds: 610,
        notes: 'Puesta a punto de tintas especiales y fondo blanco.'
      },
      { id: 'laminating', name: 'Plastificado', status: 'pending', machine: 'Plastificadora' },
      { id: 'uv_sectorizado', name: 'UV Sectorizado', status: 'pending', machine: 'Serigrafia UV 1' },
      { id: 'repujado', name: 'Repujado', status: 'pending', machine: 'Prensa de Repujado' },
      { id: 'mounting', name: 'Contraplacado', status: 'pending', machine: 'Mesa de Contraplacado' },
      { id: 'sheet_inspection', name: 'Revisión de Pliegos', status: 'pending', machine: 'Mesa de Inspección' },
      { id: 'corte', name: 'Corte', status: 'pending', machine: 'Guillotina' },
      { id: 'troquelado', name: 'Troquelado', status: 'pending', machine: 'Troqueladora 1' },
      { id: 'quality', name: 'Control de Calidad', status: 'pending', machine: 'Mesa de Control QC' },
      { id: 'dispatch', name: 'Empaque & Despacho', status: 'pending', machine: 'Zona de Despacho Logístico' }
    ],
    history: [
      {
        id: 'h-31',
        timestamp: '2026-10-21T07:30:00Z',
        userName: 'Christian',
        userRole: 'admin',
        action: 'Ingresó orden desde cotización aprobada'
      }
    ],
    createdAt: '2026-10-21T07:30:00Z',
    updatedAt: '2026-10-23T09:00:00Z'
  },
  {
    id: 'OP-2026-0185',
    purchaseOrder: 'OC-90124',
    itemCode: 'SOB-INST-04',
    client: 'Banco Metropolitano',
    jobName: 'Sobres Institucionales con Ventana y Silicona',
    productType: 'Papelería Comercial',
    quantity: 50,
    sheetsInRun: 12.5,
    paper: 'Papel Bond Offset Premium 90g',
    inkColors: '2/0 Pantone 287C Azul + Pantone 424C Gris',
    priority: 'normal',
    entryDate: '2026-10-18T09:00:00Z',
    deliveryDate: '2026-10-27T12:00:00Z',
    status: 'en_espera',
    currentStageId: 'printing',
    specialInstructions: 'Papel ingresado a bodega lote #884. Tira de silicona autoadhesiva libre de polvo.',
    mermaTotal: 0,
    unitPrice: 65,
    totalPrice: 3250,
    currency: '$',
    stages: [
      { id: 'printing', name: 'Impresión', status: 'pending', machine: 'Komori offset' },
      { id: 'laminating', name: 'Plastificado', status: 'pending', machine: 'Plastificadora' },
      { id: 'uv_sectorizado', name: 'UV Sectorizado', status: 'pending', machine: 'Serigrafia UV 1' },
      { id: 'repujado', name: 'Repujado', status: 'pending', machine: 'Prensa de Repujado' },
      { id: 'mounting', name: 'Contraplacado', status: 'pending', machine: 'Mesa de Contraplacado' },
      { id: 'sheet_inspection', name: 'Revisión de Pliegos', status: 'pending', machine: 'Mesa de Inspección' },
      { id: 'corte', name: 'Corte', status: 'pending', machine: 'Guillotina' },
      { id: 'troquelado', name: 'Troquelado', status: 'pending', machine: 'Troqueladora 1' },
      { id: 'quality', name: 'Control de Calidad', status: 'pending', machine: 'Mesa de Control QC' },
      { id: 'dispatch', name: 'Empaque & Despacho', status: 'pending', machine: 'Zona de Despacho Logístico' }
    ],
    history: [
      {
        id: 'h-41',
        timestamp: '2026-10-18T09:00:00Z',
        userName: 'Christian',
        userRole: 'admin',
        action: 'Orden en cola de programación'
      }
    ],
    createdAt: '2026-10-18T09:00:00Z',
    updatedAt: '2026-10-18T09:00:00Z'
  },
  {
    id: 'OP-2026-0180',
    purchaseOrder: 'OC-33210',
    itemCode: 'AF-JAZZ-5070',
    client: 'Festival de Jazz de la Ciudad',
    jobName: 'Afiches Promocionales 50x70 y Pasquines',
    productType: 'Afiches / Gran Formato',
    quantity: 10,
    paper: 'Couché 170g Semi-Brillo',
    inkColors: '4/0 CMYK Full Color',
    priority: 'alta',
    entryDate: '2026-10-16T14:00:00Z',
    deliveryDate: '2026-10-23T15:00:00Z',
    status: 'finalizada',
    currentStageId: 'dispatch',
    specialInstructions: 'Empacar en paquetes de 250 unidades con papel Kraft y rotulado frontal.',
    mermaTotal: 140,
    unitPrice: 280,
    totalPrice: 2800,
    currency: '$',
    stages: [
      { id: 'printing', name: 'Impresión', status: 'completed', machine: 'Komori offset', operatorName: 'Serapio' },
      { id: 'laminating', name: 'Plastificado', status: 'completed', machine: 'Plastificadora' },
      { id: 'uv_sectorizado', name: 'UV Sectorizado', status: 'completed', machine: 'Serigrafia UV 1' },
      { id: 'repujado', name: 'Repujado', status: 'completed', machine: 'Prensa de Repujado' },
      { id: 'mounting', name: 'Contraplacado', status: 'completed', machine: 'Mesa de Contraplacado' },
      { id: 'sheet_inspection', name: 'Revisión de Pliegos', status: 'completed', machine: 'Mesa de Inspección' },
      { id: 'corte', name: 'Corte', status: 'completed', machine: 'Guillotina', operatorName: 'Hector' },
      { id: 'troquelado', name: 'Troquelado', status: 'completed', machine: 'Troqueladora 1', operatorName: 'Miguel' },
      { id: 'quality', name: 'Control de Calidad', status: 'completed', machine: 'Mesa de Control QC', operatorName: 'Fernando' },
      {
        id: 'dispatch',
        name: 'Empaque & Despacho',
        status: 'completed',
        machine: 'Zona de Despacho Logístico',
        completedAt: '2026-10-23T06:00:00Z',
        operatorName: 'Fernando',
        notes: '40 paquetes rotulados listos en muelle de carga.'
      }
    ],
    history: [
      {
        id: 'h-51',
        timestamp: '2026-10-23T06:00:00Z',
        userName: 'Fernando',
        userRole: 'admin',
        action: 'Completó control de calidad y despachó al almacén'
      }
    ],
    createdAt: '2026-10-16T14:00:00Z',
    updatedAt: '2026-10-23T06:00:00Z'
  }
];
