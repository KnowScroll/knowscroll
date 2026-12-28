/** One thing that is wrong with a staging, said so that a model can put it right without seeing the rest again. */
export interface Fault {
  /** Where: `stages.1.beats.2.main`. */
  readonly at: string;
  readonly problem: string;
  /** What would be right here, when it is a choice from a list. */
  readonly choices?: readonly string[];
}

/** A paragraph as the picture sees it. */
export interface StagedParagraph {
  readonly id: string;
  readonly text: string;
  /** Somebody's own words: they fill the screen. */
  readonly quote: boolean;
}

/** Collects faults under one path. */
export class Faults {
  constructor(
    private readonly list: Fault[] = [],
    private readonly path = '',
  ) {}

  at(...steps: readonly (string | number)[]): Faults {
    return new Faults(this.list, [this.path, ...steps].filter((step) => step !== '').join('.'));
  }
  add(problem: string, choices?: readonly string[]): void {
    this.list.push(choices === undefined ? { at: this.path, problem } : { at: this.path, problem, choices });
  }
  /** Adds a fault unless `right`. */
  need(right: boolean, problem: string, choices?: readonly string[]): boolean {
    if (!right) this.add(problem, choices);
    return right;
  }
  all(): readonly Fault[] {
    return this.list;
  }
}
