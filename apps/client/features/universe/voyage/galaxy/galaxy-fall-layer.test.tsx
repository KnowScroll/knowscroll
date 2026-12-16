import { fireEvent, render, screen } from '@testing-library/react-native';
import { planFlight, type FlightPlan } from '../flight';
import { GalaxyFallLayer, holeOfDrawn, type FallGalaxy, type GalaxyFallLayerProps } from './galaxy-fall-layer';
import { leaveFall, runAt, startFall, type FallRun } from './fall-run';
import type { GalaxyDrawn } from './galaxy-renderer';
import { galaxyShape } from './galaxy-shape';
import { FIRST_LOOK } from './inside-field';

// The real layer. The crossing's stage (the GPU) is a stand-in that says whether it was mounted; the 2D canvases are
// the web's own and are proved in the browser (the clips).
let mockStageMounted = 0;
jest.mock('../../crossing/crossing-stage', () => ({
  CrossingStage: () => {
    mockStageMounted += 1;
    return null;
  },
}));
beforeEach(() => {
  mockStageMounted = 0;
});

const GALAXY: FallGalaxy = {
  name: 'Machine learning',
  question: 'Can a machine come to understand?',
  shape: galaxyShape('Machine learning', 0),
  stars: [
    { id: 'training', name: 'Training', question: 'How does a model learn from its mistakes?' },
    { id: 'efficiency', name: 'Efficiency', question: 'How do you make a huge model cheap enough to use?' },
    { id: 'attention', name: 'Attention', question: 'How does a model decide what to look at?' },
    { id: 'transformers', name: 'Transformers', question: 'Why did one design take over almost every language model?' },
  ],
};
const HERE = { stop: 'galaxy', star: null } as const;
const PLAN: FlightPlan = {
  ...planFlight({
    fromDistance: 10,
    toDistance: 1,
    peakDistance: null,
    launchFocus: [0, 0, 0],
    fromChain: [{ distance: 10, point: [0, 0, 0] }],
    toChain: [{ distance: 1, point: [0, 0, 0] }],
    touchesGround: false,
  }),
  seconds: 4,
};
const DRAWN = {
  anchors: [
    { id: 'heart', name: 'The heart of Machine learning', kind: 'heart', x: 195, y: 384, radiusPx: 62, visible: true },
  ],
  disc: { axisX: 0, axisY: -1, axisLength: 0.8 },
} as unknown as GalaxyDrawn;

const props = (run: FallRun, t: number, overrides: Partial<GalaxyFallLayerProps> = {}): GalaxyFallLayerProps => ({
  run,
  t,
  size: { width: 390, height: 844 },
  desktop: false,
  motion: true,
  galaxy: GALAXY,
  hole: holeOfDrawn(DRAWN),
  // Looking round at the questions' own height, so each is on the screen.
  look: { yaw: 0.5, pitch: 0.16, touched: true },
  onDragStart: jest.fn(),
  onDrag: jest.fn(),
  smearFrom: null,
  smear: true,
  flat: false,
  onSkip: jest.fn(),
  onLeave: jest.fn(),
  onShaderFailure: jest.fn(),
  ...overrides,
});

/** A run that is inside, `seconds` in. */
const insideRun = (seconds = 6) => runAt('inside', seconds / 10, 20, HERE, PLAN, false, HERE);

describe('falling', () => {
  it("has a way to go ahead, by a tap anywhere and by a named button, and none of the inside's buttons", async () => {
    const run = startFall(HERE, 20, PLAN, false);
    const given = props(run, 21);
    await render(<GalaxyFallLayer {...given} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Skip to the next step' }));
    await fireEvent.press(screen.getByTestId('galaxy-fall-tap', { includeHiddenElements: true }));
    expect(given.onSkip).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('button', { name: 'Leave the black hole by the way out' })).toBeNull();
  });

  it("writes the flight in's captions", async () => {
    const run = startFall(HERE, 20, PLAN, false);
    await render(<GalaxyFallLayer {...props(run, 20 + 0.5 * PLAN.seconds)} />);
    expect(screen.getByText('TIME SLOWS FOR YOU.', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText('OUT THERE, MACHINE LEARNING TURNS FASTER.', { includeHiddenElements: true })).toBeTruthy();
  });

  it("writes the edge's and the pull's", async () => {
    const edge = startFall(HERE, 20, null, false);
    const { rerender } = await render(<GalaxyFallLayer {...props(edge, 21.5)} />);
    expect(screen.getByText('The event horizon', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText('NOTHING THAT CROSSES IT COMES BACK.', { includeHiddenElements: true })).toBeTruthy();
    await rerender(<GalaxyFallLayer {...props(edge, 20 + 2 + 0.9)} />);
    expect(screen.getByText('GRAVITY WINS.', { includeHiddenElements: true })).toBeTruthy();
  });

  it('makes the crossing’s WebGL context only from the dive on, out of sight, so it is ready for the plunge, and never when the picture is flat', async () => {
    const run = startFall(HERE, 20, null, false);
    const { unmount } = await render(<GalaxyFallLayer {...props(run, 21)} />);
    // The edge and the pull do without it.
    expect(mockStageMounted).toBe(0);
    await unmount();
    await render(<GalaxyFallLayer {...props(run, 20 + 2 + 1.8 + 0.5)} />);
    expect(mockStageMounted).toBeGreaterThan(0);
    await screen.unmount();
    mockStageMounted = 0;
    await render(<GalaxyFallLayer {...props(run, 20 + 2 + 1.8 + 0.5, { flat: true })} />);
    expect(mockStageMounted).toBe(0);
  });

  it('is a region with a name, hides its captions from a screen reader and says each step once through a status region that stands empty first', async () => {
    const run = startFall(HERE, 20, null, false);
    const view = await render(<GalaxyFallLayer {...props(run, 20.05)} />);
    const region = view.getByLabelText('The fall into the black hole of Machine learning');
    expect(region.props.role).toBe('region');
    // The first moments say nothing: the status region is mounted empty, and the words are then set into it.
    expect(view.queryByText('The event horizon. Nothing that crosses it comes back.')).toBeNull();
    await view.rerender(<GalaxyFallLayer {...props(run, 21.5)} />);
    expect(view.getByText('The event horizon. Nothing that crosses it comes back.')).toBeTruthy();
    // The pictured captions are for the eye only.
    expect(view.queryByText('The event horizon')).toBeNull();
    expect(view.getByText('The event horizon', { includeHiddenElements: true })).toBeTruthy();
    await view.rerender(<GalaxyFallLayer {...props(run, 20 + 2 + 0.9)} />);
    expect(view.getByText('Gravity wins.')).toBeTruthy();
  });
});

describe('inside', () => {
  it('says what it is in words: only questions, one for each star, drag to look round, the way out is overhead', async () => {
    await render(<GalaxyFallLayer {...props(insideRun(3), 20)} />);
    expect(
      screen.getByText(
        'Inside, there are only questions. One for each star of Machine learning. Drag to look round; the way out is overhead.',
      ),
    ).toBeTruthy();
  });

  it('has a button for each question that is in front of you, named by the question, that leaves to its star', async () => {
    const given = props(insideRun(), 20);
    await render(<GalaxyFallLayer {...given} />);
    const questions = screen.getAllByTestId(/^galaxy-question-/);
    expect(questions.length).toBeGreaterThan(0);
    const training = screen.getByRole('button', { name: 'How does a model learn from its mistakes?' });
    await fireEvent.press(training);
    expect(given.onLeave).toHaveBeenCalledWith(0);
  });

  it("writes a question's words and its star's name under it", async () => {
    await render(<GalaxyFallLayer {...props(insideRun(), 20)} />);
    expect(screen.getAllByText('TRAINING').length).toBeGreaterThan(0);
  });

  it('has a named button to leave, and the way out overhead when you look up', async () => {
    const given = props(insideRun(), 20, { look: { yaw: 0.5, pitch: 1.2, touched: true } });
    await render(<GalaxyFallLayer {...given} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Leave the black hole by the way out' }));
    await fireEvent.press(screen.getByRole('button', { name: 'The way out, overhead' }));
    expect(given.onLeave).toHaveBeenNthCalledWith(1, 'out');
    expect(given.onLeave).toHaveBeenNthCalledWith(2, 'out');
  });

  it('has no way to go ahead, and no button over a star with no question', async () => {
    const quiet: FallGalaxy = { ...GALAXY, stars: GALAXY.stars.map((star) => ({ ...star, question: null })) };
    await render(<GalaxyFallLayer {...props(insideRun(), 20, { galaxy: quiet })} />);
    expect(screen.queryAllByTestId(/^galaxy-question-/)).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Skip to the next step' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Leave the black hole by the way out' })).toBeTruthy();
  });

  it('draws one still frame under reduced motion with the questions and the note in place', async () => {
    const run = startFall(HERE, 20, null, true);
    await render(<GalaxyFallLayer {...props(run, 20, { motion: false, look: { ...FIRST_LOOK, touched: false } })} />);
    expect(screen.getByRole('button', { name: 'Leave the black hole by the way out' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Skip to the next step' })).toBeNull();
    expect(screen.getByText(/^Inside, there are only questions\./)).toBeTruthy();
  });

  it('puts the note away at the first look under reduced motion, where nothing else would take it away', async () => {
    const run = startFall(HERE, 20, null, true);
    await render(
      <GalaxyFallLayer {...props(run, 20, { motion: false, look: { yaw: 0.6, pitch: 0.16, touched: true } })} />,
    );
    expect(screen.queryByText(/^Inside, there are only questions\./)).toBeNull();
  });

  it('can be skipped in the jet, and has no buttons for questions while it goes', async () => {
    const leaving = leaveFall(insideRun(), 20, HERE);
    const given = props(leaving, 20.5);
    await render(<GalaxyFallLayer {...given} />);
    expect(screen.queryByRole('button', { name: 'Leave the black hole by the way out' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Skip to the next step' }));
    expect(given.onSkip).toHaveBeenCalled();
  });
});
