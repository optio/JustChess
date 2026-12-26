/**
 * What the board draws over its squares about a move (2026-12-26):
 *
 *   trail   the last move: a dot on the square it left and a thin arrow to the square it
 *           reached, in every game type and for both players
 *   danger  what the opponent could do after a risky move: a red arrow from the attacker
 *           to the square it attacks (the blunder tip next to the board says it in words)
 *
 *   const marks = createMoveMarks(grid)
 *   marks.trail({ from, to } | null, pieces, orientation)
 *   marks.danger({ from, to } | null, orientation)
 *   trailShape(from, to, orientation)  PURE: { dot, shaft, head } in board percent; the arrow
 *                                      ends at the edge of `to`, so it never covers the piece there
 *   isOpenLine(from, to, pieces)       PURE: false when a piece stands between the squares
 *                                      (castling, a rook beside the king): then only the dot is drawn
 *
 * One <svg viewBox="0 0 100 100"> per mark over .board-grid, aria-hidden, never taking input.
 */

import { arrowGeometry, arrowShape, squareCentre } from "../training/arrow.js";
import { fileIndex, rankIndex, squareAt } from "./geometry.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const HALF_SQUARE = 6.25;
const HEAD_LENGTH = 3.6;
const HEAD_HALF_WIDTH = 2.2;
const DOT_RADIUS = 1.7;

const round = (value) => Math.round(value * 100) / 100;

export function trailShape(from, to, orientation) {
  const start = squareCentre(from, orientation);
  const end = squareCentre(to, orientation);
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy);
  const [ux, uy] = [dx / length, dy / length];
  const inside = HALF_SQUARE / Math.max(Math.abs(ux), Math.abs(uy)); // from the edge of `to` to its centre
  const tip = { x: end.x - ux * inside, y: end.y - uy * inside };
  const base = { x: tip.x - ux * HEAD_LENGTH, y: tip.y - uy * HEAD_LENGTH };
  const [nx, ny] = [-uy * HEAD_HALF_WIDTH, ux * HEAD_HALF_WIDTH];
  return {
    dot: { cx: start.x, cy: start.y, r: DOT_RADIUS },
    shaft: { x1: start.x, y1: start.y, x2: round(base.x), y2: round(base.y) },
    head: [[tip.x, tip.y], [base.x + nx, base.y + ny], [base.x - nx, base.y - ny]].map(([x, y]) => [round(x), round(y)]),
  };
}

export function isOpenLine(from, to, pieces) {
  const files = fileIndex(to) - fileIndex(from);
  const ranks = rankIndex(to) - rankIndex(from);
  const steps = Math.max(Math.abs(files), Math.abs(ranks));
  if (files !== 0 && ranks !== 0 && Math.abs(files) !== Math.abs(ranks)) return true; // a knight jumps
  for (let step = 1; step < steps; step += 1) {
    if (pieces[squareAt(fileIndex(from) + Math.sign(files) * step, rankIndex(from) + Math.sign(ranks) * step)]) return false;
  }
  return true;
}

export function createMoveMarks(grid) {
  const doc = grid.ownerDocument;

  function node(tag, attributes) {
    const made = doc.createElementNS(SVG_NS, tag);
    for (const [name, value] of Object.entries(attributes)) made.setAttribute(name, String(value));
    return made;
  }

  function layer(name) {
    const svg = node("svg", {
      class: `move-mark ${name}`, viewBox: "0 0 100 100", preserveAspectRatio: "none", "aria-hidden": "true", focusable: "false", "data-testid": name,
    });
    grid.append(svg);
    let drawn = null;
    return (key, shapes) => {
      if (key === drawn) return;
      drawn = key;
      svg.replaceChildren(...(key === null ? [] : shapes()));
      if (key === null) svg.removeAttribute("data-move");
      else svg.setAttribute("data-move", key.slice(0, 4));
    };
  }

  /** Every shape twice: a wider outline first, then the coloured shape. */
  function outlined(shapes) {
    return ["mark-edge", "mark-fill"].flatMap((className) => shapes.map(([tag, attributes]) => node(tag, { ...attributes, class: className })));
  }

  const points = (head) => head.map((point) => point.join(",")).join(" ");
  const drawTrail = layer("last-trail");
  const drawDanger = layer("danger-arrow");

  return {
    trail(move, pieces, orientation) {
      if (!move || pieces[move.from]) return drawTrail(null); // the square it left is taken again: the rings alone
      const open = isOpenLine(move.from, move.to, pieces);
      drawTrail(`${move.from}${move.to}:${orientation}:${open}`, () => {
        const { dot, shaft, head } = trailShape(move.from, move.to, orientation);
        return outlined([["circle", dot], ...(open ? [["line", shaft], ["polygon", { points: points(head) }]] : [])]);
      });
    },
    danger(threat, orientation) {
      if (!threat) return drawDanger(null);
      drawDanger(`${threat.from}${threat.to}:${orientation}`, () => {
        const { shaft, head } = arrowShape(arrowGeometry(threat.from, threat.to, orientation));
        return outlined([["line", shaft], ["polygon", { points: points(head) }]]);
      });
    },
  };
}
