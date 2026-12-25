import { fireEvent, screen, userEvent } from '@testing-library/react-native';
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

  it('takes no press while the button beside it is at work, and keeps its own words', async () => {
    const onPress = jest.fn();
    await renderOn(<CardButton label="Not now" disabled onPress={onPress} />);
    const button = screen.getByRole('button', { name: 'Not now' });
    expect(button).toBeDisabled();
    expect(button).not.toBeBusy();
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('can have a longer name than it shows', async () => {
    await renderOn(<CardButton label="Mute" accessibilityLabel="Mute notifications" onPress={jest.fn()} />);
    expect(screen.getByRole('button', { name: 'Mute notifications' })).toBeOnTheScreen();
    expect(screen.getByText('Mute')).toBeOnTheScreen();
  });

  it('is a link when it goes somewhere', async () => {
    const onPress = jest.fn();
    await renderOn(<CardButton kind="ink" small label="Open Scroll" href="/scroll/1" onPress={onPress} />);
    await fireEvent.press(screen.getByRole('link', { name: 'Open Scroll' }));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('leaves a long hold to the message it stands in', async () => {
    jest.useFakeTimers();
    const user = userEvent.setup();
    const onPress = jest.fn();
    await renderOn(<CardButton inMessage label="Read together" onPress={onPress} />);
    const button = screen.getByRole('button', { name: 'Read together' });
    await user.longPress(button, { duration: 600 });
    expect(onPress).not.toHaveBeenCalled();
    await user.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  it('is round with only its icon when its words are not drawn, and keeps its name', async () => {
    await renderOn(
      <CardButton round icon="alert" label="Mute" accessibilityLabel="Mute this thread" onPress={jest.fn()} />,
    );
    expect(screen.getByRole('button', { name: 'Mute this thread' })).toHaveStyle({ width: 44, minHeight: 44 });
    expect(screen.queryByText('Mute')).toBeNull();
  });
});
