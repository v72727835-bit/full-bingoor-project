import React from 'react';
import { Linking } from 'react-native';
import { act, create } from 'react-test-renderer';
import { ThemeProvider } from '../src/theme';
import { telLink, whatsappLink } from '../src/utils/specialOrder';

let mockSettings: Record<string, unknown> | undefined;
jest.mock('../src/store/catalogApi', () => ({ usePublicSettingsQuery: () => ({ data: mockSettings }) }));
import { SpecialOrderLines, SpecialSlide } from '../src/components/SpecialOrder';

const slide = {
  message: 'For special order call at',
  callNumber: '1234567897',
  whatsappNumber: '9876543210',
  intervalSeconds: 10,
  categoryIds: ['grocery', 'atta'],
  categorySlugs: ['grocery-kitchen'],
};

const render = (el: React.ReactElement) => {
  let tree!: ReturnType<typeof create>;
  act(() => {
    tree = create(<ThemeProvider>{el}</ThemeProvider>);
  });
  return tree;
};
const text = (tree: ReturnType<typeof create>) =>
  tree.root.findAll((n) => typeof n.props.children === 'string').map((n) => n.props.children as string).join(' ');

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
});
afterEach(() => jest.useRealTimers());

test('links: tel and WhatsApp with 91 for a 10-digit number', () => {
  expect(telLink('12345 67897')).toBe('tel:1234567897');
  expect(telLink('+91 98765 43210')).toBe('tel:+919876543210');
  expect(whatsappLink('98765 43210')).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/);
  expect(whatsappLink('+44 7700 900123')).toMatch(/^https:\/\/wa\.me\/447700900123\?/);
  expect(telLink('')).toBeNull();
});

test('lines hide while the admin has them off, and call / open WhatsApp when on', () => {
  mockSettings = { specialOrder: null };
  expect(render(<SpecialOrderLines />).toJSON()).toBeNull();
  mockSettings = { specialOrder: { callNumber: '1234567897', whatsappNumber: '9876543210' } };
  const tree = render(<SpecialOrderLines />);
  expect(text(tree)).toContain('For Special Order Call at');
  expect(text(tree)).toContain('1234567897');
  expect(text(tree)).toContain('For Special order Send WhatsApp message');
  const links = tree.root.findAll((n) => n.props.accessibilityRole === 'link' && typeof n.props.onPress === 'function');
  act(() => links[0].props.onPress());
  act(() => links[1].props.onPress());
  expect(Linking.openURL).toHaveBeenCalledWith('tel:1234567897');
  expect(Linking.openURL).toHaveBeenCalledWith(expect.stringMatching(/^https:\/\/wa\.me\/919876543210/));
});

test('slide shows only in the chosen categories (by id or slug)', () => {
  mockSettings = { specialSlide: slide };
  expect(render(<SpecialSlide categoryKeys={['snacks']} />).toJSON()).toBeNull();
  expect(render(<SpecialSlide categoryKeys={['atta']} />).root.findAll((n) => n.props.testID === 'special-slide').length).toBeGreaterThan(0);
  expect(render(<SpecialSlide categoryKeys={[undefined, 'grocery-kitchen']} />).toJSON()).not.toBeNull();
});

test('slide comes out, goes back after a second, comes out on the interval, and stays parked after ✕', () => {
  mockSettings = { specialSlide: slide };
  const tree = render(<SpecialSlide categoryKeys={['atta']} />);
  const arrowLabel = () =>
    tree.root.findAll((n) => n.props.testID === 'special-slide-arrow' && n.props.accessibilityLabel)[0].props.accessibilityLabel;
  expect(arrowLabel()).toBe('Show special order message');
  act(() => jest.advanceTimersByTime(700));
  expect(arrowLabel()).toBe('Hide special order message'); // out
  act(() => jest.advanceTimersByTime(1400));
  expect(arrowLabel()).toBe('Show special order message'); // back after ~1 s
  act(() => jest.advanceTimersByTime(10_000 - 2100 + 50));
  expect(arrowLabel()).toBe('Hide special order message'); // out again on the interval
  // ✕ parks it for good
  act(() => tree.root.findAll((n) => n.props.testID === 'special-slide-close' && n.props.onPress)[0].props.onPress());
  expect(arrowLabel()).toBe('Show special order message');
  act(() => jest.advanceTimersByTime(35_000));
  expect(arrowLabel()).toBe('Show special order message');
  // the arrow still opens it by hand
  act(() => tree.root.findAll((n) => n.props.testID === 'special-slide-arrow' && n.props.onPress)[0].props.onPress());
  expect(arrowLabel()).toBe('Hide special order message');
});
