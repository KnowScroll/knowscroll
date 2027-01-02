import { bear } from './animals/bear.js';
import { bee } from './animals/bee.js';
import { bird } from './animals/bird.js';
import { cat } from './animals/cat.js';
import { cow } from './animals/cow.js';
import { dog } from './animals/dog.js';
import { fish } from './animals/fish.js';
import { frog } from './animals/frog.js';
import { rat } from './animals/rat.js';
import { sheep } from './animals/sheep.js';
import { snake } from './animals/snake.js';
import { whale } from './animals/whale.js';
import { bank } from './bank.js';
import { blackHole } from './black-hole.js';
import { board } from './board/index.js';
import { boat } from './boat/index.js';
import { blood } from './body/blood.js';
import { brain } from './body/brain.js';
import { eye } from './body/eye.js';
import { germ } from './body/germ.js';
import { heart } from './body/heart.js';
import { lungs } from './body/lungs.js';
import { nerve } from './body/nerve.js';
import { skeleton } from './body/skeleton.js';
import { bridge } from './bridge/index.js';
import { cart } from './cart.js';
import { castle } from './castle.js';
import { chimneys } from './chimneys.js';
import { church } from './church.js';
import { cloud } from './cloud.js';
import { coach } from './coach.js';
import { comet } from './comet.js';
import { crowd } from './crowd.js';
import { earth } from './earth.js';
import { fire } from './fire.js';
import { flag } from './flag.js';
import { flare } from './flare.js';
import { flower } from './flower.js';
import { gate } from './gate.js';
import { hand } from './hand/index.js';
import { horse } from './horse.js';
import { house } from './house.js';
import { hut } from './hut.js';
import { iceberg } from './iceberg.js';
import { island } from './island.js';
import { lift } from './lift.js';
import { lighthouse } from './lighthouse.js';
import { lightning } from './lightning.js';
import type { DrawThing } from './look.js';
import { mill } from './mill.js';
import { moon } from './moon.js';
import type { MoreThing } from './more-names.js';
import { neonSign } from './neon-sign.js';
import { railing } from './railing.js';
import { mountain } from './mountain/index.js';
import { palace } from './palace.js';
import { person } from './person/index.js';
import { planet } from './planet/index.js';
import { portrait } from './portrait/index.js';
import { rider } from './rider.js';
import { rock } from './rock.js';
import { sheaves } from './sheaves.js';
import { shop } from './shop.js';
import { star } from './star/index.js';
import { strongbox } from './strongbox.js';
import { sun } from './sun.js';
import { tent } from './tent.js';
import { tower } from './tower.js';
import { town } from './town/index.js';
import { tree } from './tree/index.js';
import { balloon } from './vehicles/balloon.js';
import { bicycle } from './vehicles/bicycle.js';
import { car } from './vehicles/car.js';
import { plane } from './vehicles/plane.js';
import { rocket } from './vehicles/rocket.js';
import { satellite } from './vehicles/satellite.js';
import { snowmobile } from './vehicles/snowmobile.js';
import { train } from './vehicles/train.js';
import { truck } from './vehicles/truck.js';
import { wall } from './wall.js';
import { warehouse } from './warehouse.js';
import { waterJet } from './water-jet/index.js';
import { wave } from './wave.js';
import { windmill } from './windmill.js';
import type { ThingName } from '@knowscroll/scroll-model/stage';

/** Every drawing but those of the objects and machines (`more.ts`). Nothing here may import them, or they are fetched with every cover. */
export const THING_ART: Readonly<Record<Exclude<ThingName, MoreThing>, DrawThing>> = {
  balloon,
  bank,
  bear,
  bee,
  bicycle,
  bird,
  'black-hole': blackHole,
  board,
  blood,
  boat,
  brain,
  bridge,
  car,
  cart,
  castle,
  cat,
  chimneys,
  church,
  cloud,
  coach,
  comet,
  cow,
  crowd,
  dog,
  earth,
  eye,
  fire,
  fish,
  flag,
  flare,
  flower,
  frog,
  gate,
  germ,
  hand,
  heart,
  horse,
  house,
  hut,
  iceberg,
  island,
  lift,
  lighthouse,
  lightning,
  lungs,
  mill,
  moon,
  mountain,
  nerve,
  'neon-sign': neonSign,
  railing,
  palace,
  person,
  plane,
  planet,
  portrait,
  rat,
  rider,
  rock,
  rocket,
  satellite,
  sheaves,
  sheep,
  shop,
  skeleton,
  snake,
  snowmobile,
  star,
  strongbox,
  sun,
  tent,
  tower,
  town,
  train,
  tree,
  truck,
  wall,
  warehouse,
  'water-jet': waterJet,
  wave,
  whale,
  windmill,
};
