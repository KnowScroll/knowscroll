import type { ThingName } from '../catalogue/index.js';
import type { Drawing } from '../drawing.js';
import type { ThreadColour, MapBeat, MapPlace, MapStage, SketchStage } from '../language.js';
import type { Light, Moon, PlaceName, Weather } from '../places.js';
import type { SketchTone } from '../marks.js';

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
  /** The year the stage plays in, when the text gives one: who passes by dresses for it. */
  readonly year: number | undefined;
  /** It gives none, and yet something stands in it that only our own time has. */
  readonly ofToday: boolean;
  readonly light: Between<Light>;
  readonly weather: Between<Weather>;
  /**
   * What hangs in the sky of the place. Neither is there when the story shows a sun or a moon of its own. `risen` is how far the moon
   * has come out, 0 to 1. `world`: under a picture in space the edge of a world may be seen, because the story shows no whole one.
   */
  readonly sky: { readonly sun: boolean; readonly moon: Moon; readonly risen: number; readonly world: boolean };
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
  /** 1 while the title of the cover stands over the picture, 0 once it has gone. A wall is bare up there until then. */
  readonly titled: number;
}

export type MapTraveller = NonNullable<MapBeat['travel']>['by'];
export type MapState = NonNullable<MapPlace['state']>;

/** From one place to another, bent so that it leads around the water. */
export interface MapWay {
  readonly from: MapSpot;
  readonly bend: MapSpot;
  readonly to: MapSpot;
}
/** Where the coast comes to a place: its middle along the coast, and where the water ends there. */
export interface Bay {
  readonly along: number;
  /** So far to each side the water stays at the place, and on this much more it goes back to the line of the coast. */
  readonly half: number;
  readonly back: number;
  readonly line: number;
}
export interface MapFrame {
  readonly kind: 'map';
  /** 1 while the title of the cover stands over the map, 0 once it has gone. The camera stays further away until then. */
  readonly titled: number;
  readonly land: MapStage['land'];
  readonly bays: readonly Bay[];
  readonly light: MapStage['light'];
  readonly camera: Camera;
  /** How high above the ground its highest place reaches under the title of a cover. */
  readonly highest: number;
  readonly places: readonly {
    readonly id: string;
    readonly as: MapPlace['as'];
    readonly x: number;
    readonly y: number;
    /** The ships of a port, seen from its middle and in its own size. None where it has no water. */
    readonly ships: readonly MapSpot[];
    readonly alpha: number;
    readonly scale: number;
    readonly state: Between<MapState>;
    readonly thread: boolean;
    readonly seed: number;
  }[];
  readonly names: readonly PlacedWords[];
  readonly joins: readonly {
    readonly key: string;
    readonly way: MapWay;
    readonly drawn: number;
  }[];
  readonly travel: {
    readonly by: MapTraveller;
    readonly way: MapWay;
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
  /** 1 while the title of the cover stands over the drawing, 0 once it has gone. What reaches up there is out of sight until then. */
  readonly titled: number;
  /** How high its first picture reaches above the ground. On a cover all of that stands under the title. */
  readonly height: number;
}

export type StageFrame = SceneFrame | MapFrame | SketchFrame;

/** What the reader sees at one reading position: one stage, or one that tears open to show the next. */
export interface Picture {
  /** What the drawings paint yellow is the thread of the story, and gets this colour. */
  readonly colour: ThreadColour;
  readonly under: StageFrame;
  readonly over: { readonly frame: StageFrame; readonly torn: number } | null;
}
