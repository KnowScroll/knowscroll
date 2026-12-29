import type { ThingName } from '@knowscroll/scroll-model/stage';
import type { DrawThing } from '../look.js';
import { anchor } from './anchor.js';
import { barrel } from './barrel.js';
import { bed } from './bed.js';
import { bell } from './bell.js';
import { book } from './book.js';
import { bottle } from './bottle.js';
import { bust } from './bust.js';
import { gravestone } from './gravestone.js';
import { candle } from './candle.js';
import { gear } from './gear.js';
import { arrow } from './arrow.js';
import { ballotBox } from './ballot-box.js';
import { snowGlobe } from './snow-globe.js';
import { plate } from './plate.js';
import { gift } from './gift.js';
import { basket } from './basket.js';
import { stove } from './stove.js';
import { keg } from './keg.js';
import { generator } from './generator.js';
import { slot } from './slot.js';
import { cards } from './cards.js';
import { servers } from './servers.js';
import { robot } from './robot.js';
import { screen } from './screen.js';
import { radio } from './radio.js';
import { computer } from './computer.js';
import { telephone } from './telephone.js';
import { microscope } from './microscope.js';
import { spyglass } from './spyglass.js';
import { camera } from './camera.js';
import { chair } from './chair.js';
import { clock } from './clock.js';
import { coat } from './coat.js';
import { spool } from './spool.js';
import { paperclip } from './paperclip.js';
import { needle } from './needle.js';
import { hammer } from './hammer.js';
import { doorknob } from './doorknob.js';
import { cloth } from './cloth.js';
import { coins } from './coins.js';
import { crate } from './crate.js';
import { cup } from './cup.js';
import { door } from './door.js';
import { gun } from './gun.js';
import { hat } from './hat.js';
import { jar } from './jar.js';
import { key } from './key.js';
import { ladder } from './ladder.js';
import { lamp } from './lamp.js';
import { letter } from './letter.js';
import { paper } from './paper.js';
import { writingPen } from './pen.js';
import { rope } from './rope.js';
import { scales } from './scales.js';
import { sword } from './sword.js';
import { table } from './table.js';

/** Things people use, hold and open. */
export const OBJECT_ART = {
  anchor,
  barrel,
  bed,
  bell,
  book,
  bottle,
  bust,
  gravestone,
  candle,
  gear,
  arrow,
  'ballot-box': ballotBox,
  'snow-globe': snowGlobe,
  plate,
  gift,
  basket,
  stove,
  keg,
  generator,
  slot,
  cards,
  servers,
  robot,
  screen,
  radio,
  computer,
  telephone,
  spyglass,
  microscope,
  camera,
  chair,
  clock,
  coat,
  spool,
  paperclip,
  needle,
  hammer,
  doorknob,
  cloth,
  coins,
  crate,
  cup,
  door,
  gun,
  hat,
  jar,
  key,
  ladder,
  lamp,
  letter,
  paper,
  pen: writingPen,
  rope,
  scales,
  sword,
  table,
} satisfies Partial<Record<ThingName, DrawThing>>;
