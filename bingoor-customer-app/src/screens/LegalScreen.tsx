import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import React from 'react';
import { FlatList, View } from 'react-native';
import privacy from '../content/privacy.json';
import terms from '../content/terms.json';
import type { AppStackParamList } from '../navigation/types';
import { gutter, radius, space, themed } from '../theme';
import { AppHeader } from '../ui/AppHeader';
import { Screen } from '../ui/Screen';
import { Txt } from '../ui/Text';

interface LegalItem {
  kind: 'p' | 'li';
  text: string;
}
interface LegalSection {
  heading: string | null;
  items: LegalItem[];
}

/*
 * Same wording as bingoor.com/privacy and bingoor.com/terms: the JSON files are
 * copies of bingoor-web/src/content, so copy them again when the website text changes.
 */
const DOCS = {
  privacy: { title: 'Privacy Policy', updated: 'Last updated in January 2025', sections: privacy as LegalSection[] },
  terms: { title: 'Terms & Conditions', updated: 'Updated in January 2026', sections: terms as LegalSection[] },
};

export type LegalDoc = keyof typeof DOCS;

type Props = NativeStackScreenProps<AppStackParamList, 'Legal'>;

export function LegalScreen({ route }: Props) {
  const { title, updated, sections } = DOCS[route.params.doc];
  return (
    <Screen>
      <AppHeader title={title} />
      <FlatList
        data={sections}
        keyExtractor={(_, i) => String(i)}
        contentContainerStyle={styles.content}
        initialNumToRender={6}
        ListHeaderComponent={
          <Txt variant="caption" tone="muted" style={styles.updated}>
            {updated}
          </Txt>
        }
        renderItem={({ item }) => (
          <View style={styles.section}>
            {item.heading ? (
              <Txt variant="h4" style={styles.heading}>
                {item.heading}
              </Txt>
            ) : null}
            {item.items.map((it, j) =>
              it.kind === 'li' ? (
                <View key={j} style={styles.li}>
                  <Txt variant="body" tone="body" style={styles.bullet}>
                    •
                  </Txt>
                  <Txt variant="body" tone="body" style={styles.liText}>
                    {it.text}
                  </Txt>
                </View>
              ) : (
                <Txt key={j} variant="body" tone="body" style={styles.para}>
                  {it.text}
                </Txt>
              ),
            )}
          </View>
        )}
      />
    </Screen>
  );
}

const styles = themed(({ c }) => ({
  content: { padding: gutter, paddingBottom: space.xxl },
  updated: { marginBottom: space.md },
  section: { backgroundColor: c.surfaceRaised, borderRadius: radius.lg, padding: space.lg, marginBottom: space.md },
  heading: { marginBottom: space.sm },
  para: { marginBottom: space.sm },
  li: { flexDirection: 'row', gap: space.sm, marginBottom: space.sm },
  bullet: { width: 12 },
  liText: { flex: 1 },
}));
