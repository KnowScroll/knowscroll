import type { PieceName } from '../pieces/index.js';
import type { ThingName } from '../catalogue/index.js';
import type { Drawing, Stroke } from '../drawing.js';
import type { BenchStage, MapBeat, MapPlace, MapStage, SketchStage } from '../language.js';
import type { Light, Moon, PlaceName, Weather } from '../places.js';
import type { SketchTone } from '../sketch.js';

/** Something on its way from one state to the next. `share` is 0 at `from` and 1 at `to`. */
export interface Between<T> {
  readonly from: T;
  readonly to: T;
  readonly share: number;
}

export interface PlacedThing {
  /** Stable while the stage lasts: the thing's id, with a number for each copy of it. */
  readonly key: string;
  readonly draw:
    { readonly kind: 'library'; readonly name: ThingName } | { readonly kind: 'drawn'; readonly drawing: Drawing };
  /** Its foot, in stage units: the ground is 0 and up is negative. */
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly flipped: boolean;
  readonly alpha: number;
  readonly state: Between<string>;
  readonly look: string;
  readonly count: number;
  readonly sign: string;
  readonly thread: boolean;
  /** Its legs, wheels or oars are going. */
  readonly moving: number;
  /** How far it has come, in stage units: what turns the wheels. */
  readonly travelled: number;
  /** Small motion follows time and not only the finger: a coach that rolls on. */
  readonly rolling: boolean;
  readonly seed: number;
}

/** What small things stand on, and what keeps people out of the sea. */
export interface Support {
  readonly kind: 'table' | 'quay' | 'rock' | 'bank' | 'palm';
  readonly x: number;
  readonly width: number;
  readonly height: number;
  readonly alpha: number;
}

export interface PlacedWords {
  readonly text: string;
  /** The middle of the line and its foot. */
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly alpha: number;
}

export interface Camera {
  /** The point of the scene that comes to the middle of the picture. */
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

export interface SceneFrame {
  readonly kind: 'scene';
  readonly place: PlaceName;
  readonly light: Between<Light>;
  readonly weather: Between<Weather>;
  /** What hangs in the sky of the place. Neither is there when the story shows a sun or a moon of its own. */
  readonly sky: { readonly sun: boolean; readonly moon: Moon };
  /** How far the reader has moved along the ground, for hills that go by more slowly than fences. */
  readonly pan: number;
  /** The ground rolls by on its own while something travels, 0 to 1. */
  readonly rolling: number;
  readonly camera: Camera;
  readonly supports: readonly Support[];
  /** From the back to the front. */
  readonly things: readonly PlacedThing[];
  readonly label: PlacedWords | null;
  readonly number: PlacedWords | null;
  /** 1 when somebody's words fill the screen and the place lies dark behind them. */
  readonly hushed: number;
  /** A hundred people, some of them inside the light. */
  readonly share: { readonly part: Between<number>; readonly inside: 'light' | 'town'; readonly alpha: number } | null;
}

export type MapTraveller = NonNullable<MapBeat['travel']>['by'];
export type MapState = NonNullable<MapPlace['state']>;

export interface MapFrame {
  readonly kind: 'map';
  readonly land: MapStage['land'];
  readonly light: MapStage['light'];
  readonly camera: Camera;
  readonly places: readonly {
    readonly id: string;
    readonly as: MapPlace['as'];
    readonly x: number;
    readonly y: number;
    readonly alpha: number;
    readonly scale: number;
    readonly state: Between<MapState>;
    readonly thread: boolean;
    readonly seed: number;
  }[];
  readonly names: readonly PlacedWords[];
  readonly joins: readonly {
    readonly key: string;
    readonly from: MapSpot;
    readonly to: MapSpot;
    readonly drawn: number;
  }[];
  readonly travel: {
    readonly by: MapTraveller;
    readonly from: MapSpot;
    readonly to: MapSpot;
    readonly alpha: number;
  } | null;
  readonly ring: {
    readonly x: number;
    readonly y: number;
    readonly rx: number;
    readonly ry: number;
    readonly alpha: number;
    /** Its size, on its lower edge: "12 miles". */
    readonly words: PlacedWords;
  } | null;
  /** The villages to be seen now, the nearest to the middle first. */
  readonly villages: readonly MapSpot[];
  readonly number: PlacedWords | null;
}
export interface MapSpot {
  readonly x: number;
  readonly y: number;
}

interface PartPlace {
  readonly id: string;
  /** Its middle on the sheet before it moved, and how far it has gone from there. */
  readonly pivot: MapSpot;
  readonly dx: number;
  readonly dy: number;
  readonly turn: number;
  readonly alpha: number;
  readonly thread: boolean;
}
export type BenchPartFrame =
  | (PartPlace & { readonly kind: 'drawn'; readonly strokes: readonly Stroke[] })
  | (PartPlace & {
      readonly kind: 'piece';
      readonly name: PieceName;
      readonly width: number;
      readonly height: number;
      readonly state: Between<string>;
      readonly seed: number;
    });

export interface BenchFrame {
  readonly kind: 'bench';
  readonly sheet: BenchStage['sheet'];
  /** The sheet of 100 by 100 on the stage: its top left corner and the length of one unit. */
  readonly origin: MapSpot;
  readonly unit: number;
  readonly camera: Camera;
  readonly parts: readonly BenchPartFrame[];
  /** The name of one part, beside it or on the dark ground, and where a thin line from it touches the part. */
  readonly label: (PlacedWords & { readonly to: MapSpot; readonly on: 'sheet' | 'ground' }) | null;
  readonly number: PlacedWords | null;
}

/** One mark of a sketch as it is now, on the stage. */
export interface SketchMarkFrame {
  readonly tone: SketchTone;
  readonly alpha: number;
  /** Null for a filled outline. */
  readonly line: { readonly width: number; readonly dashed: boolean } | null;
  readonly paths: readonly (readonly (readonly [x: number, y: number])[])[];
  readonly seed: number;
}
export interface SketchFrame {
  readonly kind: 'sketch';
  readonly sheet: SketchStage['sheet'];
  readonly marks: readonly SketchMarkFrame[];
  /** Each stands on a small sheet of paper. */
  readonly names: readonly PlacedWords[];
  readonly number: PlacedWords | null;
}

export type StageFrame = SceneFrame | MapFrame | BenchFrame | SketchFrame;

/** What the reader sees at one reading position: one stage, or one that tears open to show the next. */
export interface Picture {
  readonly under: StageFrame;
  readonly over: { readonly frame: StageFrame; readonly torn: number } | null;
}
