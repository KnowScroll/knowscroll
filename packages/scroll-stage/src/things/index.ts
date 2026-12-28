import type { ThingName } from '@knowscroll/scroll-model/stage';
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
import { bank } from './bank.js';
import { blackHole } from './black-hole.js';
import { boat } from './boat/index.js';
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
import { flower } from './flower.js';
import { gate } from './gate.js';
import { hand } from './hand/index.js';
import { horse } from './horse.js';
import { house } from './house.js';
import { hut } from './hut.js';
import { iceberg } from './iceberg.js';
import { island } from './island.js';
import { lighthouse } from './lighthouse.js';
import { lightning } from './lightning.js';
import type { DrawThing } from './look.js';
import { mill } from './mill.js';
import { MACHINE_ART } from './machines/index.js';
import { moon } from './moon.js';
import { mountain } from './mountain/index.js';
import { OBJECT_ART } from './objects/index.js';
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
import { wall } from './wall.js';
import { warehouse } from './warehouse.js';
import { wave } from './wave.js';
import { windmill } from './windmill.js';

export const THING_ART: Partial<Record<ThingName, DrawThing>> = {
  ...MACHINE_ART,
  ...OBJECT_ART,
  bank,
  bear,
  bee,
  bird,
  'black-hole': blackHole,
  boat,
  bridge,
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
  fire,
  fish,
  flag,
  flower,
  frog,
  gate,
  hand,
  horse,
  house,
  hut,
  iceberg,
  island,
  lighthouse,
  lightning,
  mill,
  moon,
  mountain,
  palace,
  person,
  planet,
  portrait,
  rat,
  rider,
  rock,
  sheaves,
  sheep,
  shop,
  snake,
  star,
  strongbox,
  sun,
  tent,
  tower,
  town,
  tree,
  wall,
  warehouse,
  wave,
  windmill,
};
