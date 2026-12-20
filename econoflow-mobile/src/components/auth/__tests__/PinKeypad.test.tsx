import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { PinDots, PinKeypad } from '../PinKeypad';

jest.mock('../../../theme/useAppTheme', () => ({
  useAppTheme: () => ({
    colors: {
      primary: '#0f76a8',
      onSurface: '#0d2137',
    },
  }),
}));

const press = async (testID: string) => {
  await act(async () => {
    fireEvent.press(screen.getByTestId(testID));
  });
};

describe('PinKeypad', () => {
  it('renders every digit from 0 to 9', async () => {
    await render(<PinKeypad onDigit={jest.fn()} onBackspace={jest.fn()} />);

    for (const digit of '0123456789') {
      expect(screen.getByTestId(`pin-key-${digit}`)).toBeTruthy();
    }
  });

  it('reports the digit that was pressed', async () => {
    const onDigit = jest.fn();
    await render(<PinKeypad onDigit={onDigit} onBackspace={jest.fn()} />);

    await press('pin-key-7');

    expect(onDigit).toHaveBeenCalledWith('7');
  });

  it('reports backspace', async () => {
    const onBackspace = jest.fn();
    await render(<PinKeypad onDigit={jest.fn()} onBackspace={onBackspace} />);

    await press('pin-key-backspace');

    expect(onBackspace).toHaveBeenCalledTimes(1);
  });

  it('does not report presses while disabled', async () => {
    const onDigit = jest.fn();
    const onBackspace = jest.fn();
    await render(
      <PinKeypad onDigit={onDigit} onBackspace={onBackspace} disabled />,
    );

    await press('pin-key-1');
    await press('pin-key-backspace');

    expect(onDigit).not.toHaveBeenCalled();
    expect(onBackspace).not.toHaveBeenCalled();
  });
});

describe('PinDots', () => {
  it('renders the maximum number of dots', async () => {
    await render(<PinDots length={2} max={6} />);

    expect(screen.getAllByTestId('pin-dot-filled')).toHaveLength(2);
    expect(screen.getAllByTestId('pin-dot-empty')).toHaveLength(4);
  });

  it('renders no empty dots when the input is full', async () => {
    await render(<PinDots length={4} max={4} />);

    expect(screen.getAllByTestId('pin-dot-filled')).toHaveLength(4);
    expect(screen.queryAllByTestId('pin-dot-empty')).toHaveLength(0);
  });
});
