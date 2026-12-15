import { View } from 'react-native';
import { fireEvent, screen } from '@testing-library/react-native';
import { renderOn } from '../test-support/render';
import { CardRow } from './card-row';

describe('CardRow', () => {
  it('is a button with both its lines in its name', async () => {
    const onPress = jest.fn();
    await renderOn(
      <CardRow leading={<View testID="face" />} label="Message a friend" detail="Say hello" onPress={onPress} />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Message a friend, Say hello' }));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('face')).toBeOnTheScreen();
  });

  it('is a checkbox when it can be picked with others, and says when it can’t be', async () => {
    const onPress = jest.fn();
    await renderOn(
      <>
        <CardRow label="Kenji Mori" detail="@kenji" checked onPress={onPress} />
        <CardRow label="Meera Iyer" detail="In the thread" checked={false} disabled onPress={onPress} />
      </>,
    );
    expect(screen.getByRole('checkbox', { name: 'Kenji Mori, @kenji' })).toBeChecked();
    const meera = screen.getByRole('checkbox', { name: 'Meera Iyer, In the thread' });
    expect(meera).not.toBeChecked();
    expect(meera).toBeDisabled();
    await fireEvent.press(meera);
    expect(onPress).not.toHaveBeenCalled();
  });
});
