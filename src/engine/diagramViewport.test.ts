import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_DIAGRAM_ZOOM,
  MIN_DIAGRAM_ZOOM,
  clampZoom,
  computeFitToScreenZoom,
  formatZoomPercent,
  stepZoomIn,
  stepZoomOut,
} from './diagramViewport';

test('stepZoomIn and stepZoomOut increment/decrement and clamp to [25%, 250%]', () => {
  assert.equal(stepZoomIn(1), 1.15);
  assert.equal(stepZoomOut(1), 0.85);
  assert.equal(stepZoomIn(MAX_DIAGRAM_ZOOM), MAX_DIAGRAM_ZOOM);
  assert.equal(stepZoomOut(MIN_DIAGRAM_ZOOM), MIN_DIAGRAM_ZOOM);
  assert.equal(clampZoom(Number.NaN), 1);
  assert.equal(formatZoomPercent(0.654), '65%');
});

test('computeFitToScreenZoom scales down large data structures so the entire diagram fits in viewport', () => {
  // Large 12-node linked list (~2500px wide) inside a 680x540 Visual Stage canvas
  const zoom = computeFitToScreenZoom({
    viewportWidth: 680,
    viewportHeight: 540,
    contentWidth: 2500,
    contentHeight: 300,
  });

  // Available width = 648 -> 648 / 2500 = 0.2592 -> 0.26
  assert.equal(zoom, 0.26);
  assert.ok(zoom >= MIN_DIAGRAM_ZOOM && zoom < 1);
});

test('computeFitToScreenZoom fits tall trees/graphs by height and caps small diagrams cleanly', () => {
  // Tall diagram (680x1100) inside 700x520 viewport
  const tallZoom = computeFitToScreenZoom({
    viewportWidth: 700,
    viewportHeight: 520,
    contentWidth: 680,
    contentHeight: 1100,
  });
  // Available height = 472 -> 472 / 1100 = 0.43
  assert.equal(tallZoom, 0.43);

  // Small 2-node diagram (400x200) inside 700x540 viewport -> capped at 1.25 (125%)
  const smallZoom = computeFitToScreenZoom({
    viewportWidth: 700,
    viewportHeight: 540,
    contentWidth: 400,
    contentHeight: 200,
  });
  assert.equal(smallZoom, 1.25);
});
