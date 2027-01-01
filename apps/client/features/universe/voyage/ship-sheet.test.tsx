import { fireEvent, render, screen } from '@testing-library/react-native';
import { ShipSheet } from './ship-sheet';

describe('"Your ship"', () => {
  it('is named, says where the ship last landed and offers the way back there', async () => {
    const goBack = jest.fn();
    await render(<ShipSheet place="Tides" onGoBack={goBack} onClose={jest.fn()} />);
    expect(screen.getByTestId('universe-ship-sheet')).toHaveProp('role', 'dialog');
    expect(screen.getByTestId('universe-ship-sheet')).toHaveProp('accessibilityLabel', 'Your ship');
    expect(screen.getByText('Your ship')).toBeOnTheScreen();
    expect(screen.getByTestId('universe-ship-title')).toHaveTextContent('You last landed at Tides');
    await fireEvent.press(screen.getByRole('button', { name: 'Go back there' }));
    expect(goBack).toHaveBeenCalledTimes(1);
  });

  it('offers nothing to go back to before the ship has landed anywhere', async () => {
    await render(<ShipSheet place={undefined} onGoBack={jest.fn()} onClose={jest.fn()} />);
    expect(screen.getByTestId('universe-ship-title')).toHaveTextContent('You have not landed anywhere yet');
    expect(screen.queryByRole('button', { name: 'Go back there' })).toBeNull();
  });

  it('closes by its Close button', async () => {
    const close = jest.fn();
    await render(<ShipSheet place="Tides" onGoBack={jest.fn()} onClose={close} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(close).toHaveBeenCalledTimes(1);
  });
});
