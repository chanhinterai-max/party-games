// v19.5 3D cube orientation math — mirrors the CSS transforms exactly.
// Cube element transform: rotateZ(rz) rotateX(rx) rotateY(ry)  (CSS applies right-to-left: Ry, then Rx, then Rz).
// Face placement (local +Z of the face points outward):
//   front: none | back: rotateY(180) | right: rotateY(90) | left: rotateY(-90) | top: rotateX(90) | bottom: rotateX(-90)
export const SYMBOLS = ['gourd', 'crab', 'fish', 'tiger', 'chicken', 'prawn'];
export const FACE_OF = { gourd: 'front', crab: 'back', fish: 'right', tiger: 'left', chicken: 'top', prawn: 'bottom' };

const D2R = Math.PI / 180;
export const RX = (a) => { a *= D2R; return [[1, 0, 0], [0, Math.cos(a), -Math.sin(a)], [0, Math.sin(a), Math.cos(a)]]; };
export const RY = (a) => { a *= D2R; return [[Math.cos(a), 0, Math.sin(a)], [0, 1, 0], [-Math.sin(a), 0, Math.cos(a)]]; };
export const RZ = (a) => { a *= D2R; return [[Math.cos(a), -Math.sin(a), 0], [Math.sin(a), Math.cos(a), 0], [0, 0, 1]]; };
export const mul = (A, B) => A.map((r, i) => B[0].map((_, j) => r.reduce((acc, _, k) => acc + A[i][k] * B[k][j], 0)));
export const mv = (M, [x, y, z]) => [M[0][0] * x + M[0][1] * y + M[0][2] * z, M[1][0] * x + M[1][1] * y + M[1][2] * z, M[2][0] * x + M[2][1] * y + M[2][2] * z];
const I = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

export const FACE_MATRIX = {
  front: I,
  back: RY(180),
  right: RY(90),
  left: RY(-90),
  top: RX(90),
  bottom: RX(-90),
};

export function cubeMatrix(rx, ry, rz) {
  return mul(RZ(rz), mul(RX(rx), RY(ry)));
}

// Canonical upright orientation that brings each face straight to the camera (+Z).
const TARGET = {
  front: [0, 0, 0],
  back: [0, 180, 0],
  right: [0, -90, 0],
  left: [0, 90, 0],
  top: [-90, 0, 0],
  bottom: [90, 0, 0],
};
export function targetRotation(sym) {
  return [...TARGET[FACE_OF[sym]]];
}

// Which icon faces the camera most, and whether that icon is upright (its local up maps to screen up).
export function visibleFace(rx, ry, rz) {
  const C = cubeMatrix(rx, ry, rz);
  let best = null, bestZ = -Infinity;
  for (const sym of SYMBOLS) {
    const n = mv(mul(C, FACE_MATRIX[FACE_OF[sym]]), [0, 0, 1]);
    if (n[2] > bestZ) { bestZ = n[2]; best = sym; }
  }
  const up = mv(mul(C, FACE_MATRIX[FACE_OF[best]]), [0, -1, 0]);
  return { face: best, upright: up[1] < -0.999 && Math.abs(up[0]) < 1e-6, up };
}
