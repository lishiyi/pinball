import type { TableHeightOption } from '../game/debugProbe';

export const TABLE_WIDTH = 360;

export interface StageBox {
  width: number;
  height: number;
}

/**
 * Computes aspect-fit dimensions for the logical pinball playfield inside any viewport container.
 */
export function computeAspectFit(stageBox: StageBox, tableHeight: TableHeightOption) {
  const scale = Math.min(stageBox.width / TABLE_WIDTH, stageBox.height / tableHeight);
  const fittedW = Math.floor(TABLE_WIDTH * scale);
  const fittedH = Math.floor(tableHeight * scale);
  return { scale, fittedW, fittedH };
}
