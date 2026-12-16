import { fireEvent, screen } from '@testing-library/react-native';
import { renderOn } from '../test-support/render';
import { CardButton } from './card-button';

describe('CardButton', () => {
  it('is one button with its words as its name', async () => {
    const onPress = jest.fn();
    await renderOn(<CardButton label="Start thread" icon="branch" onPress={onPress} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Start thread' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('says what it is doing, and takes no second press, while it is busy', async () => {
    const onPress = jest.fn();
    await renderOn(<CardButton label="Start thread" busyLabel="Starting" busy onPress={onPress} />);
    const button = screen.getByRole('button', { name: 'Starting' });
    expect(button).toBeBusy();
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('can have a longer name than it shows', async () => {
    await renderOn(<CardButton label="Mute" accessibilityLabel="Mute notifications" onPress={jest.fn()} />);
    expect(screen.getByRole('button', { name: 'Mute notifications' })).toBeOnTheScreen();
    expect(screen.getByText('Mute')).toBeOnTheScreen();
  });
});
