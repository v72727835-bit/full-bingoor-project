import React from 'react';
import { act, create } from 'react-test-renderer';
import terms from '../src/content/terms.json';
import { LegalScreen } from '../src/screens/LegalScreen';
import { ThemeProvider } from '../src/theme';

jest.mock('../src/ui/AppHeader', () => ({ AppHeader: ({ title }: { title: string }) => title }));
jest.mock('../src/ui/Screen', () => ({ Screen: ({ children }: { children: React.ReactNode }) => children }));

test.each(['privacy', 'terms'] as const)('the %s screen renders the policy', (doc) => {
  const route = { params: { doc } };
  let tree!: ReturnType<typeof create>;
  act(() => {
    tree = create(
      <ThemeProvider>
        <LegalScreen {...({ route } as unknown as React.ComponentProps<typeof LegalScreen>)} />
      </ThemeProvider>,
    );
  });
  const out = tree.root
    .findAll((n) => typeof n.props.children === 'string')
    .map((n) => n.props.children as string)
    .join('\n');
  expect(tree.root.findAll((n) => n.props.title !== undefined)[0].props.title).toBe(doc === 'terms' ? 'Terms & Conditions' : 'Privacy Policy');
  expect(out).toContain(doc === 'terms' ? 'Updated in January 2026' : 'Last updated in January 2025');
});

test('the words the client asked to drop are not in the terms', () => {
  expect(JSON.stringify(terms)).not.toMatch(/sensitive|sex|tobacco/i);
});
