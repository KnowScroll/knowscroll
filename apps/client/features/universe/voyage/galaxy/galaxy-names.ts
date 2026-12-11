/**
 * Where the names written on a galaxy go (the prototype's label pass, map section 2.4): each under its light, or over it
 * where that would overlap a name already placed, or not written at all where both would. Pure. The order is priority:
 * the black hole's name first, then the stars in the order they formed. Only the written name moves or goes; every
 * place keeps its button wherever its name is.
 */
export interface NameToPlace {
  readonly id: string;
  /** The point the name is for, layout points. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** How far under the point the name's top stands, and how far over it its bottom. */
  readonly below: number;
  readonly above: number;
}

export interface PlacedName {
  readonly id: string;
  /** The name's box: centred on `x`, its top at `top`. */
  readonly x: number;
  readonly top: number;
}

interface Box {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

const overlaps = (a: Box, b: Box): boolean =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** Places names in order; a name that fits neither under nor over its point is left out. */
export function placeNames(names: readonly NameToPlace[], keepOut: readonly Box[] = []): PlacedName[] {
  const taken: Box[] = [...keepOut];
  const placed: PlacedName[] = [];
  for (const name of names) {
    const boxAt = (top: number): Box => ({
      left: name.x - name.width / 2,
      right: name.x + name.width / 2,
      top,
      bottom: top + name.height,
    });
    const choice = [boxAt(name.y + name.below), boxAt(name.y - name.above - name.height)].find(
      (box) => !taken.some((other) => overlaps(box, other)),
    );
    if (choice === undefined) continue;
    taken.push(choice);
    placed.push({ id: name.id, x: name.x, top: choice.top });
  }
  return placed;
}
