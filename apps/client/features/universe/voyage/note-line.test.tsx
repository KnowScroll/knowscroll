import { act, render, screen } from '@testing-library/react-native';
import { NOTE_MS, resetNotes, showNote } from '../universe-note';
import { NoteLine } from './note-line';

beforeEach(() => jest.useFakeTimers());
afterEach(async () => {
  await act(() => {
    resetNotes();
  });
  jest.useRealTimers();
});

/** The line is a live region mounted empty, which a test reads whether or not it has anything in it. */
const line = () => screen.getByTestId('universe-note-line', { includeHiddenElements: true });

describe('the note line', () => {
  it('is a polite live region that is there before any note and takes no touch', async () => {
    await render(<NoteLine reducedMotion owner="own" />);
    expect(line()).toHaveProp('role', 'status');
    expect(line()).toHaveProp('aria-live', 'polite');
    expect(line()).toHaveProp('pointerEvents', 'none');
    expect(screen.queryByTestId('universe-note')).toBeNull();
  });

  it('says a note inside that same region, and with reduced motion it is there and then gone: no fade', async () => {
    await render(<NoteLine reducedMotion owner="own" />);
    const region = line();
    await act(() => {
      showNote('Lately: a note.', 'own');
    });
    expect(screen.getByTestId('universe-note')).toHaveTextContent('Lately: a note.');
    expect(line()).toBe(region);
    await act(() => {
      jest.advanceTimersByTime(NOTE_MS);
    });
    expect(screen.queryByTestId('universe-note')).toBeNull();
  });

  it('fades out, and is gone once it has', async () => {
    await render(<NoteLine reducedMotion={false} owner="own" />);
    await act(() => {
      showNote('A note', 'own');
    });
    expect(screen.getByTestId('universe-note')).toBeOnTheScreen();
    await act(() => {
      jest.advanceTimersByTime(NOTE_MS + 400);
    });
    expect(screen.queryByTestId('universe-note')).toBeNull();
  });

  it('shows what is left of a note standing when it mounts, and nothing of one that has gone', async () => {
    showNote('Standing', 'own');
    await render(<NoteLine reducedMotion owner="own" />);
    expect(screen.getByTestId('universe-note')).toHaveTextContent('Standing');
    await act(() => {
      jest.advanceTimersByTime(NOTE_MS);
    });
    await render(<NoteLine reducedMotion owner="own" />);
    expect(line()).toBeOnTheScreen();
    expect(screen.queryByTestId('universe-note')).toBeNull();
  });

  it('never shows the other Universe’s note: a guest’s note after Leave, or Lately just before a visit', async () => {
    showNote('You are a guest here.', 'visit');
    await render(<NoteLine reducedMotion owner="own" />);
    expect(screen.queryByTestId('universe-note')).toBeNull();
    await act(() => {
      showNote('Lately: a note.', 'own');
    });
    expect(screen.getByTestId('universe-note')).toHaveTextContent('Lately: a note.');
    await render(<NoteLine reducedMotion owner="visit" />);
    expect(screen.queryByTestId('universe-note')).toBeNull();
    await act(() => {
      jest.advanceTimersByTime(NOTE_MS);
    });
  });
});
