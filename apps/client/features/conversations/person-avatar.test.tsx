import { render, screen } from '@testing-library/react-native';
import { personColourOf, universe, youColour } from '@knowscroll/design-tokens';
import { initialOf, PersonAvatar } from './person-avatar';

const ravi = { kind: 'person' as const, personId: 'person-ravi', displayName: 'Ravi Menon', handle: 'ravi' };
const face = () => screen.getByTestId('person-avatar', { includeHiddenElements: true });

describe('PersonAvatar', () => {
  it('is the colour a person has everywhere, with their letter in ink', async () => {
    await render(<PersonAvatar person={ravi} />);
    expect(face()).toHaveStyle({ backgroundColor: personColourOf(ravi.personId).face });
    expect(screen.getByText('R', { includeHiddenElements: true })).toHaveStyle({ color: universe.ink });
  });

  it('is yellow when it is you', async () => {
    await render(<PersonAvatar person={ravi} you />);
    expect(face()).toHaveStyle({ backgroundColor: youColour.face });
  });

  it('is decoration: the name is always written beside it', async () => {
    await render(<PersonAvatar person={ravi} />);
    expect(screen.queryByText('R')).toBeNull();
  });

  it('has a letter that grows with a large face, and the usual one in a small face', async () => {
    const letter = () => screen.getByText('R', { includeHiddenElements: true });
    const view = await render(<PersonAvatar person={ravi} size={100} />);
    expect(letter()).toHaveStyle({ fontSize: 42 });
    await view.rerender(<PersonAvatar person={ravi} size={44} />);
    expect(letter()).toHaveStyle({ fontSize: 15 });
  });

  it('takes the first letter as a person reads it', () => {
    expect(initialOf('  éva')).toBe('É');
    expect(initialOf('')).toBe('?');
  });
});
