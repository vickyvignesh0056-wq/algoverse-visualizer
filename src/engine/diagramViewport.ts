export const MIN_DIAGRAM_ZOOM = 0.25;
export const MAX_DIAGRAM_ZOOM = 2.5;
export const DEFAULT_ZOOM_STEP = 0.15;

export interface FitToScreenInput {
  viewportWidth: number;
  viewportHeight: number;
  contentWidth: number;
  contentHeight: number;
  paddingX?: number;
  paddingY?: number;
  maxFitZoom?: number;
}

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  const clamped = Math.max(MIN_DIAGRAM_ZOOM, Math.min(MAX_DIAGRAM_ZOOM, zoom));
  return Math.round(clamped * 100) / 100;
}

export function stepZoomIn(current: number, step: number = DEFAULT_ZOOM_STEP): number {
  return clampZoom(current + step);
}

export function stepZoomOut(current: number, step: number = DEFAULT_ZOOM_STEP): number {
  return clampZoom(current - step);
}

/**
 * Calculates the scale factor that fits a diagram's intrinsic viewBox cleanly
 * inside the visible Visual Stage canvas without clipping.
 * - Large diagrams scale down cleanly (down to MIN_DIAGRAM_ZOOM = 25%).
 * - Small diagrams scale up modestly up to `maxFitZoom` (default 125%) so they stay crisp.
 */
export function computeFitToScreenZoom({
  viewportWidth,
  viewportHeight,
  contentWidth,
  contentHeight,
  paddingX = 32,
  paddingY = 48,
  maxFitZoom = 1.25,
}: FitToScreenInput): number {
  if (
    !Number.isFinite(viewportWidth) ||
    !Number.isFinite(viewportHeight) ||
    !Number.isFinite(contentWidth) ||
    !Number.isFinite(contentHeight) ||
    viewportWidth <= 0 ||
    viewportHeight <= 0 ||
    contentWidth <= 0 ||
    contentHeight <= 0
  ) {
    return 1;
  }

  const availW = Math.max(80, viewportWidth - paddingX);
  const availH = Math.max(80, viewportHeight - paddingY);

  const scaleX = availW / contentWidth;
  const scaleY = availH / contentHeight;
  const rawScale = Math.min(scaleX, scaleY, maxFitZoom);

  return clampZoom(rawScale);
}

export function formatZoomPercent(zoom: number): string {
  return `${Math.round(clampZoom(zoom) * 100)}%`;
}
