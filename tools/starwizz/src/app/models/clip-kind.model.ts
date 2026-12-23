/**
 * What the next clip would be: one whole camera move (a set Custom Path, or a 3D Arrive), a
 * timed clip, or nothing yet because a Custom Path is still being framed.
 */
export type ClipKind = 'pass' | 'timed' | 'framing';
