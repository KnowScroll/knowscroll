/**
 * How many pages of a story play inside a thing: in a cell, in a machine, under the ground. Told what is right, small models still put up to
 * nine of twelve pages there, and it reads like a lesson with one picture. In stories that people wanted to finish it was four at most.
 */
export const INSIDE_PAGES = { beats: 2, paragraphs: 4 } as const;

const INSIDE =
  /\b(?:cutaway|cut (?:open|away|in half)|cross[- ]section|(?:under|in|through) (?:a|the) microscope|microscope view|underground|under(?:neath)? the (?:ground|earth|surface)|cells?|nerves?|bacteri\w+|germs?|molecules?|atoms?|membranes?)\b/iu;

/** The places, counted from 0, of the pictures that play inside a thing, by what they let us see. */
export const insideOnes = (pictures: readonly { readonly see: string }[]): readonly number[] =>
  pictures.flatMap(({ see }, index) => (INSIDE.test(see) ? [index] : []));
