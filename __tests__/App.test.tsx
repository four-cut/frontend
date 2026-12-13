/**
 * @format
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import App from '../App';

// 업데이트 확인은 실제 네트워크를 탄다. 여기서는 화면이 뜨는지만 본다.
jest.mock('../src/update/useUpdatePrompt', () => ({
  useUpdatePrompt: () => null,
}));

test('renders correctly', async () => {
  await ReactTestRenderer.act(() => {
    ReactTestRenderer.create(<App />);
  });
});
