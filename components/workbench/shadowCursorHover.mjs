// Computes whether the animated shadow cursor is currently positioned over its target button.
// Adds small hysteresis once hovered so CSS hover transforms do not oscillate at the target edge.
const HOVER_HYSTERESIS_PX = 4;
const MIN_VISIBLE_OPACITY = .1;

export function isShadowCursorOnTarget(cursorBox, targetRect, opacity, wasHovered = false) {
  if (!cursorBox || !targetRect || !(targetRect.width > 0) || !(targetRect.height > 0)) return false;
  if (!Number.isFinite(opacity) || opacity <= MIN_VISIBLE_OPACITY) return false;
  const x = cursorBox.left + (cursorBox.width || 0) / 2;
  const y = cursorBox.top + (cursorBox.height || 0) / 2;
  const pad = wasHovered ? HOVER_HYSTERESIS_PX : 0;
  return (
    x >= targetRect.left - pad &&
    x <= targetRect.right + pad &&
    y >= targetRect.top - pad &&
    y <= targetRect.bottom + pad
  );
}
