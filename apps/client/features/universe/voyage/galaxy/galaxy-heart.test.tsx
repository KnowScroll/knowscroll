import { fireEvent, render } from '@testing-library/react-native';
import { HoleCard } from './galaxy-heart';

describe('the black hole’s card', () => {
  it('begins the fall from its "Fall in" button, and says nothing is unbuilt', async () => {
    const onFall = jest.fn();
    const view = await render(<HoleCard name="Machine learning" question={null} onClose={jest.fn()} onFall={onFall} />);
    const button = view.getByRole('button', { name: 'Fall in' });
    await fireEvent.press(button);
    expect(onFall).toHaveBeenCalledTimes(1);
    expect(view.queryByText(/not built yet|next session/i)).toBeNull();
    expect(view.getByText(/Fall in, and the whole field turns inside out around you\./)).toBeTruthy();
  });

  it('keeps its words without a question, as it was: what the hole is, and no question', async () => {
    const view = await render(
      <HoleCard name="Machine learning" question={null} onClose={jest.fn()} onFall={jest.fn()} />,
    );
    expect(view.getByText('The black hole at the heart of Machine learning')).toBeTruthy();
    expect(view.getByText(/The one place everything here turns round\./)).toBeTruthy();
    expect(view.queryByText(/The question everything here circles\./)).toBeNull();
  });

  it('offers no button where no fall can be played, and does not promise one', async () => {
    const view = await render(<HoleCard name="Machine learning" question={null} onClose={jest.fn()} />);
    expect(view.queryByRole('button', { name: /Fall in/ })).toBeNull();
    expect(view.queryByText(/Fall in/)).toBeNull();
    expect(view.getByRole('button', { name: 'Close' })).toBeTruthy();
  });

  it('shows the catalogue’s question where one is given', async () => {
    const view = await render(
      <HoleCard
        name="Machine learning"
        question="Can a machine come to understand?"
        onClose={jest.fn()}
        onFall={jest.fn()}
      />,
    );
    expect(view.getByText('Can a machine come to understand?')).toBeTruthy();
    expect(view.getByText(/The question everything here circles\./)).toBeTruthy();
  });
});
