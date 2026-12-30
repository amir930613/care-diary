export type BodyView = 'front' | 'back';
export interface Shape { d: string }
export interface Region { id: string; label: string; views: Partial<Record<BodyView, Shape[]>> }

const ellipse = (cx: number, cy: number, rx: number, ry: number): Shape => {
  const a = rx * 0.5523, b = ry * 0.5523;
  return { d: `M${cx - rx} ${cy}C${cx - rx} ${cy - b} ${cx - a} ${cy - ry} ${cx} ${cy - ry}C${cx + a} ${cy - ry} ${cx + rx} ${cy - b} ${cx + rx} ${cy}C${cx + rx} ${cy + b} ${cx + a} ${cy + ry} ${cx} ${cy + ry}C${cx - a} ${cy + ry} ${cx - rx} ${cy + b} ${cx - rx} ${cy}Z` };
};
const both = (cx: number, cy: number, rx: number, ry: number): Shape[] => [ellipse(cx, cy, rx, ry), ellipse(320 - cx, cy, rx, ry)];
const S = (d: string): Shape => ({ d });

/** Order matters: later regions lie on top and win the tap. */
export const REGIONS: Region[] = [
  { id: 'head', label: 'Голова', views: { front: [ellipse(160, 60, 38, 48)], back: [ellipse(160, 60, 38, 48)] } },
  { id: 'chest', label: 'Грудная клетка', views: { front: [S('M112 158C130 148 190 148 208 158C212 184 210 210 204 232C176 244 144 244 116 232C110 210 108 184 112 158Z')] } },
  { id: 'upperback', label: 'Верхняя часть спины', views: { back: [S('M112 158C130 148 190 148 208 158C212 184 210 212 204 238C176 248 144 248 116 238C110 212 108 184 112 158Z')] } },
  { id: 'lowerback', label: 'Поясница', views: { back: [S('M116 250C144 258 176 258 204 250C203 276 205 300 212 324C180 332 140 332 108 324C115 300 117 276 116 250Z')] } },
  { id: 'upperarm', label: 'Плечевая часть рук', views: { front: both(238, 216, 16, 32), back: both(238, 216, 16, 32) } },
  { id: 'forearm', label: 'Предплечья', views: { front: both(262, 318, 17, 38), back: both(262, 318, 17, 38) } },
  { id: 'hand', label: 'Кисти', views: { front: both(277, 397, 29, 42), back: both(277, 397, 29, 42) } },
  { id: 'thigh', label: 'Бёдра', views: { front: both(195, 454, 24, 52), back: both(195, 454, 24, 52) } },
  { id: 'knee', label: 'Колени', views: { front: both(191, 528, 21, 20), back: both(191, 528, 21, 20) } },
  { id: 'shin', label: 'Голени', views: { front: both(190, 600, 22, 48), back: both(190, 600, 22, 48) } },
  { id: 'foot', label: 'Стопы', views: { front: both(191, 682, 20, 22), back: both(191, 682, 20, 22) } },
  { id: 'neck', label: 'Шея', views: { front: [S('M141 100C150 110 170 110 179 100L182 126C170 134 150 134 138 126Z')] } },
  { id: 'cervical', label: 'Шейный отдел (сзади)', views: { back: [S('M141 96C150 102 170 102 179 96L183 128C170 136 150 136 137 128Z')] } },
  { id: 'shoulders', label: 'Плечи', views: { front: both(226, 162, 22, 20), back: both(226, 162, 22, 20) } },
  { id: 'supraclavicular', label: 'Надключичная область', views: { front: both(188, 137, 15, 7) } },
  { id: 'pericardium', label: 'Область перикарда', views: { front: [ellipse(174, 196, 21, 24)] } },
  { id: 'elbow', label: 'Локтевые сгибы', views: { front: both(246, 264, 15, 15) } },
  { id: 'abdomen', label: 'Брюшная стенка', views: { front: [S('M118 244C145 252 175 252 202 244C201 272 204 300 210 328C190 346 130 346 110 328C116 300 119 272 118 244Z')] } },
  { id: 'navel', label: 'Пупок', views: { front: [ellipse(160, 300, 11, 11)] } },
  { id: 'bladder', label: 'Область мочевого пузыря', views: { front: [ellipse(160, 360, 26, 13)] } },
  { id: 'hips', label: 'Тазобедренные суставы', views: { front: both(212, 374, 14, 24), back: both(212, 374, 14, 24) } },
  { id: 'spine', label: 'Позвоночник', views: { back: [S('M152 142C152 132 168 132 168 142V322C168 332 152 332 152 322Z')] } },
  { id: 'sacrum', label: 'Крестец', views: { back: [S('M141 338C152 332 168 332 179 338C178 354 169 370 160 376C151 370 142 354 141 338Z')] } },
  { id: 'sagittal', label: 'Сагиттальный шов головы', views: { front: [S('M153 10H167V34C167 42 153 42 153 34Z')], back: [S('M153 10H167V62C167 71 153 71 153 62Z')] } },
];
export const regionLabel = (id: string): string => REGIONS.find((r) => r.id === id)?.label ?? id;
