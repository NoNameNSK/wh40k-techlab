// Dotted territory lines from Event Companion v1.3, in battlefield inches.
// Pages with straight, axis-aligned boundaries use the standard table midline.
const boundaries = [
  { pages: [9, 18, 25, 28, 37, 39, 47, 49, 53], line: [{ x: 33.858, y: 0.4584 }, { x: 26.0454, y: 43.7708 }] },
  { pages: [11, 13, 20, 24, 27, 34, 41, 44], line: [{ x: 59.6075, y: 0.275 }, { x: 0.17, y: 43.8626 }] },
  { pages: [12, 15, 26, 29, 38, 42, 45, 50, 51], line: [{ x: 59.5349, y: 19.0759 }, { x: 0.2325, y: 24.9173 }] },
  { pages: [16], line: [{ x: 44.815, y: 0.4948 }, { x: 15.1747, y: 43.8076 }] },
  { pages: [21, 32, 36, 46, 48, 52], line: [{ x: 44.7326, y: 0.3861 }, { x: 15.1468, y: 43.8071 }] },
  { pages: [43], line: [{ x: 33.9932, y: 0.4453 }, { x: 26.1806, y: 43.7577 }] },
] as const;

export function armageddonTerritoryLine(layoutId: string) {
  const page = Number(/^armageddon-v1\.3-p(\d+)$/.exec(layoutId)?.[1]);
  return boundaries.find(({ pages }) => (pages as readonly number[]).includes(page))?.line;
}
