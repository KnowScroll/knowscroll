import type { MapStage } from '../language.js';
import type { Faults, StagedParagraph } from './fault.js';
import { saysNumber, saysWords } from './said.js';

export function checkMap(
  stage: MapStage,
  paragraphs: ReadonlyMap<string, StagedParagraph>,
  whole: string,
  faults: Faults,
): void {
  const ids = Object.keys(stage.places);
  faults.at('places').need(ids.length <= 6, 'a map holds at most 6 places');
  for (const [id, place] of Object.entries(stage.places)) {
    faults.at('places', id, 'name').need(saysWords(whole, place.name), `the text does not say "${place.name}"`);
  }
  stage.beats.forEach((beat, index) => {
    const where = faults.at('beats', index);
    const shown = (id: string, slot: string): void => {
      if (where.at(slot).need(ids.includes(id), `there is no place "${id}" on this map`, ids)) {
        where.at(slot).need(beat.show.includes(id), `"${id}" is not shown in this picture: add it to show`);
      }
    };
    beat.show.forEach((id, slot) =>
      where.at('show', slot).need(ids.includes(id), `there is no place "${id}" on this map`, ids),
    );
    for (const id of Object.keys(beat.now ?? {}))
      where.at('now', id).need(ids.includes(id), `there is no place "${id}" on this map`, ids);
    if (beat.travel !== undefined) {
      shown(beat.travel.from, 'travel.from');
      shown(beat.travel.to, 'travel.to');
      const wet = stage.land === 'open-sea' || stage.land === 'island';
      where
        .at('travel', 'by')
        .need(beat.travel.by !== 'ship' || wet, 'a ship would cross dry land here: take the land "open-sea"');
      where.at('travel').need(beat.travel.from !== beat.travel.to, 'a journey needs two places');
    }
    beat.joins?.forEach(([from, to], join) => {
      shown(from, `joins.${join}.0`);
      shown(to, `joins.${join}.1`);
    });
    const text = paragraphs.get(beat.p)?.text ?? '';
    if (beat.ring !== undefined) {
      shown(beat.ring.around, 'ring.around');
      where.at('ring', 'text').need(saysWords(text, beat.ring.text), `the paragraph does not say "${beat.ring.text}"`);
    }
    if (beat.villages !== undefined) {
      where.at('villages').need(saysNumber(text, String(beat.villages)), `the paragraph does not say ${beat.villages}`);
    }
  });
}
