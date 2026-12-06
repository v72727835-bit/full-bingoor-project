import React from 'react';
import { StatusBar } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Provider as StoreProvider } from 'react-redux';
import { AuthProvider } from './src/context/AuthContext';
import { loadLang } from './src/store/language';
import { CartProvider } from './src/context/CartContext';
import { WishlistProvider } from './src/context/WishlistContext';
import RootNavigator from './src/navigation/RootNavigator';
import { store } from './src/store';
import { TabsProvider } from './src/navigation/TabsContext';
import { ThemeProvider, useTheme } from './src/theme';
import { ErrorBoundary } from './src/ui/ErrorBoundary';
import { ToastProvider } from './src/ui/Toast';

/**
 * Provider order: Store -> Theme -> SafeArea -> Toast -> Auth -> Cart -> Wishlist -> Tabs.
 * Toast is above Auth because cart and wishlist raise toasts and need the user.
 */
// The customer's English / Hindi choice from last time.
loadLang();

export default function App() {
  return (
    <StoreProvider store={store}>
      <ThemeProvider>
        <SafeAreaProvider>
          <ThemedStatusBar />
          <ToastProvider>
            <AuthProvider>
              <CartProvider>
                <WishlistProvider>
                  <TabsProvider>
                    <ErrorBoundary>
                      <RootNavigator />
                    </ErrorBoundary>
                  </TabsProvider>
                </WishlistProvider>
              </CartProvider>
            </AuthProvider>
          </ToastProvider>
        </SafeAreaProvider>
      </ThemeProvider>
    </StoreProvider>
  );
}

/** Status bar sits on the dark brand band in both themes, so light icons. */
function ThemedStatusBar() {
  const { c } = useTheme();
  return <StatusBar barStyle={c.mode === 'light' ? 'dark-content' : 'light-content'} />;
}
