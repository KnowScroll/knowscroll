import { fireEvent, screen } from '@testing-library/react-native';
import { renderOn } from '../test-support/render';
import { CardField } from './card-field';

describe('CardField', () => {
  it('is a field with its words over it as its name', async () => {
    const onChange = jest.fn();
    await renderOn(<CardField label="Thread name (optional)" value="" onChange={onChange} maxLength={80} />);
    const field = screen.getByLabelText('Thread name (optional)');
    expect(field).toHaveProp('maxLength', 80);
    await fireEvent.changeText(field, 'Moon & tides');
    expect(onChange).toHaveBeenCalledWith('Moon & tides');
    expect(screen.getByText('Thread name (optional)', { includeHiddenElements: true })).toBeOnTheScreen();
  });

  it('has its words inside when it starts with an icon, as a search does', async () => {
    await renderOn(<CardField icon="search" label="Search your friends" value="" onChange={jest.fn()} />);
    expect(screen.getByLabelText('Search your friends')).toHaveProp('placeholder', 'Search your friends');
    expect(screen.queryByText('Search your friends', { includeHiddenElements: true })).toBeNull();
  });

  it('can’t be written in while it is settled', async () => {
    await renderOn(<CardField label="Thread name (optional)" value="Moon" onChange={jest.fn()} disabled />);
    expect(screen.getByLabelText('Thread name (optional)')).toBeDisabled();
  });
});
