import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

type State = { failed: boolean };

/**
 * Last line of defence: a render error anywhere below shows a "try again"
 * screen instead of closing the app. It uses only plain React Native views
 * (no theme, no context) so it still works when those are what broke.
 */
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error('Unhandled render error', error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <View style={styles.root} accessibilityLiveRegion="polite">
        <Text style={styles.title}>Something went wrong</Text>
        <Text style={styles.text}>Please try again. Your saved login is kept.</Text>
        <Pressable onPress={() => this.setState({ failed: false })} style={styles.button} accessibilityRole="button" accessibilityLabel="Try again">
          <Text style={styles.buttonText}>Try again</Text>
        </Pressable>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, backgroundColor: '#FFFFFF' },
  title: { fontSize: 20, fontWeight: '800', color: '#0F172A', textAlign: 'center' },
  text: { fontSize: 14, color: '#64748B', textAlign: 'center', marginTop: 8 },
  button: { marginTop: 22, paddingVertical: 12, paddingHorizontal: 28, borderRadius: 12, backgroundColor: '#0F172A' },
  buttonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
});
