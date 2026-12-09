import { createBuildQueue, distanceFromScreen, type BuildClock, type BuildJob } from './build-queue';

/** A clock that runs a task only when told to: one call of `tick` is one task after one paint. */
function manualClock(): BuildClock & { tick(): boolean; readonly queued: number } {
  const tasks: (() => void)[] = [];
  return {
    later: (task) => {
      tasks.push(task);
    },
    tick() {
      const task = tasks.shift();
      if (task === undefined) return false;
      task();
      return true;
    },
    get queued() {
      return tasks.length;
    },
  };
}

function job(name: string, log: string[], distance: () => number = () => 0): BuildJob {
  return { run: () => log.push(name), distance };
}

describe('the queue drawings are built through', () => {
  it('runs one job per task, so nothing waits behind more than one drawing', () => {
    const clock = manualClock();
    const queue = createBuildQueue(clock);
    const log: string[] = [];
    queue.add(job('a', log));
    queue.add(job('b', log));
    queue.add(job('c', log));
    expect(log).toEqual([]);
    expect(queue.waiting).toBe(3);
    clock.tick();
    expect(log).toEqual(['a']);
    clock.tick();
    expect(log).toEqual(['a', 'b']);
    clock.tick();
    expect(log).toEqual(['a', 'b', 'c']);
    expect(clock.tick()).toBe(false);
    expect(queue.waiting).toBe(0);
  });

  it('asks for one task at a time, never a task for each job at once', () => {
    const clock = manualClock();
    const queue = createBuildQueue(clock);
    for (const name of ['a', 'b', 'c', 'd']) queue.add(job(name, []));
    expect(clock.queued).toBe(1);
  });

  it('takes the job nearest the screen first, and the first queued among those on screen', () => {
    const clock = manualClock();
    const queue = createBuildQueue(clock);
    const log: string[] = [];
    queue.add(job('far', log, () => 2400));
    queue.add(job('near', log, () => 300));
    queue.add(job('seen-1', log, () => 0));
    queue.add(job('seen-2', log, () => 0));
    while (clock.tick());
    expect(log).toEqual(['seen-1', 'seen-2', 'near', 'far']);
  });

  it('asks how far a figure is when a job is picked, so a reader who scrolled meanwhile gets what is now near', () => {
    const clock = manualClock();
    const queue = createBuildQueue(clock);
    const log: string[] = [];
    let scrollTop = 0;
    const at = (top: number) => () => Math.abs(top - scrollTop);
    queue.add(job('top', log, at(0)));
    queue.add(job('middle', log, at(1000)));
    queue.add(job('bottom', log, at(2000)));
    clock.tick();
    expect(log).toEqual(['top']);
    scrollTop = 2000; // the reader jumps to the end
    clock.tick();
    expect(log).toEqual(['top', 'bottom']);
    clock.tick();
    expect(log).toEqual(['top', 'bottom', 'middle']);
  });

  it('forgets a job taken out (a figure that went away), and a job added later is run too', () => {
    const clock = manualClock();
    const queue = createBuildQueue(clock);
    const log: string[] = [];
    const remove = queue.add(job('gone', log));
    queue.add(job('stays', log));
    remove();
    clock.tick();
    expect(log).toEqual(['stays']);
    expect(clock.tick()).toBe(false);
    queue.add(job('later', log));
    clock.tick();
    expect(log).toEqual(['stays', 'later']);
  });

  it('goes on with the rest when a job throws', () => {
    const clock = manualClock();
    const queue = createBuildQueue(clock);
    const log: string[] = [];
    queue.add({
      run: () => {
        throw new Error('no drawing');
      },
      distance: () => 0,
    });
    queue.add(job('after', log));
    expect(() => clock.tick()).toThrow('no drawing');
    clock.tick();
    expect(log).toEqual(['after']);
  });
});

describe('how far a plate is from the screen', () => {
  const plate = (top: number, bottom: number, width = 300): Element =>
    ({ getBoundingClientRect: () => ({ top, bottom, width, height: bottom - top }) }) as unknown as Element;

  const screen = 800;
  beforeEach(() => {
    Object.defineProperty(window, 'innerHeight', { value: screen, configurable: true });
  });

  it('is 0 for a plate any of which is on screen', () => {
    expect(distanceFromScreen(plate(100, 400))).toBe(0);
    expect(distanceFromScreen(plate(-200, 20))).toBe(0);
    expect(distanceFromScreen(plate(screen - 50, screen + 250))).toBe(0);
  });

  it('is the gap to the screen for one above or below it', () => {
    expect(distanceFromScreen(plate(screen + 500, screen + 800))).toBe(500);
    expect(distanceFromScreen(plate(-900, -300))).toBe(300);
  });

  it('is as far as can be for a plate that is not there or not laid out', () => {
    expect(distanceFromScreen(null)).toBe(Number.POSITIVE_INFINITY);
    expect(distanceFromScreen(plate(0, 0, 0))).toBe(Number.POSITIVE_INFINITY);
  });
});
