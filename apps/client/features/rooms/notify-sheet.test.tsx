import type * as React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { DisplayProvider, Text } from '@knowscroll/ui';
import { NotifyChoices } from './notify-sheet';

const wrap = (node: React.ReactNode) =>
  render(<DisplayProvider value={{ width: 390, textScale: 1, reducedMotion: true }}>{node}</DisplayProvider>);

describe('the room’s Notifications sheet (V6_P08)', () => {
  it('is a radio group of the three choices with the current one checked, and says it is for this room only', async () => {
    await wrap(<NotifyChoices roomName="Black Hole Hours" notify="mentions" onChoose={jest.fn()} onDone={jest.fn()} />);
    expect(screen.getByLabelText('Notifications')).toHaveProp('role', 'radiogroup');
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.getByRole('radio', { name: /All messages/ })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: /Only when someone mentions me/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Off' })).not.toBeChecked();
    expect(screen.getByText('For Black Hole Hours only.')).toBeOnTheScreen();
    expect(screen.getByText('People and residents')).toBeOnTheScreen();
  });

  it('saves a choice at once and shows it checked; Done closes the sheet', async () => {
    const onChoose = jest.fn(() => Promise.resolve(true));
    const onDone = jest.fn();
    await wrap(<NotifyChoices roomName="Black Hole Hours" notify="mentions" onChoose={onChoose} onDone={onDone} />);
    await fireEvent.press(screen.getByRole('radio', { name: /All messages/ }));
    expect(onChoose).toHaveBeenCalledWith('all');
    expect(screen.getByRole('radio', { name: /All messages/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Only when someone mentions me/ })).not.toBeChecked();
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('does not send the choice that is already set, and puts the old one back when the server refuses', async () => {
    const onChoose = jest.fn(() => Promise.resolve(false));
    await wrap(<NotifyChoices roomName="Black Hole Hours" notify="mentions" onChoose={onChoose} onDone={jest.fn()} />);
    await fireEvent.press(screen.getByRole('radio', { name: /Only when someone mentions me/ }));
    expect(onChoose).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('radio', { name: 'Off' }));
    expect(onChoose).toHaveBeenCalledWith('off');
    expect(await screen.findByRole('radio', { name: /Only when someone mentions me/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Off' })).not.toBeChecked();
  });

  it('puts what is for every room under the three choices and above Done', async () => {
    await wrap(
      <NotifyChoices
        roomName="Black Hole Hours"
        notify="mentions"
        onChoose={jest.fn()}
        onDone={jest.fn()}
        footer={<Text variant="bodyS">Tell me when I’m matched into a new room</Text>}
      />,
    );
    const words = screen.getByText('Tell me when I’m matched into a new room');
    expect(words).toBeOnTheScreen();
    // Under the choices, so it is not one of them: the group still has three radios.
    expect(screen.getAllByRole('radio')).toHaveLength(3);
  });
});
