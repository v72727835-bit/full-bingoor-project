import { NavigationContainer, DefaultTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import React from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import { FadeSlide, Pulse } from '../components/anim';
import { Button } from '../components/Button';

const LOGO = require('../assets/logo-mark.png');
import { useAuth } from '../context/AuthContext';
import RiderHome from '../screens/RiderHome';
import LoginScreen from '../screens/LoginScreen';
import ForgotPasswordScreen from '../screens/ForgotPasswordScreen';
import { PrivacyScreen, TermsScreen } from '../screens/LegalScreen';
import ContactScreen from '../screens/ContactScreen';
import DeleteAccountScreen from '../screens/DeleteAccountScreen';
import { colors } from '../theme';

export type AuthStackParamList = { Login: undefined; ForgotPassword: undefined; Privacy: undefined; Terms: undefined };
export type AppStackParamList = { RiderHome: undefined; Privacy: undefined; Terms: undefined; Contact: undefined; DeleteAccount: undefined };

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const AppStack = createNativeStackNavigator<AppStackParamList>();
const navTheme = { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: colors.background, primary: colors.primary } };

function Splash() {
  return (
    <View style={styles.splash}>
      <FadeSlide>
        <Pulse style={styles.splashLogo}><Image source={LOGO} style={styles.splashLogoImg} /></Pulse>
      </FadeSlide>
      <FadeSlide delay={120}><Text style={styles.brand}>Bingoor Delivery Partner</Text></FadeSlide>
      <FadeSlide delay={220}><Text style={styles.splashTag}>Deliver happiness, earn every ride</Text></FadeSlide>
      <ActivityIndicator color={colors.primary} style={{ marginTop: 22 }} />
    </View>
  );
}

function Offline({ onRetry }: { onRetry: () => void }) {
  return (
    <View style={styles.splash}>
      <Image source={LOGO} style={[styles.splashLogoImg, { marginBottom: 18 }]} />
      <Text style={styles.brand}>No connection</Text>
      <Text style={[styles.splashTag, { paddingHorizontal: 32 }]}>Cannot reach Bingoor. Check your internet and try again.</Text>
      <Button title="Try again" onPress={onRetry} style={{ marginTop: 22, alignSelf: 'stretch', marginHorizontal: 40 }} />
    </View>
  );
}

export default function RootNavigator() {
  const { user, initializing, offline, retry } = useAuth();
  if (initializing) return <Splash />;
  if (offline) return <Offline onRetry={retry} />;
  return <NavigationContainer theme={navTheme}>
    {user?.role === 'rider' ? <><AppStack.Navigator screenOptions={{ headerShown: false }}><AppStack.Screen name="RiderHome" component={RiderHome} /><AppStack.Screen name="Privacy" component={PrivacyScreen} /><AppStack.Screen name="Terms" component={TermsScreen} /><AppStack.Screen name="Contact" component={ContactScreen} /><AppStack.Screen name="DeleteAccount" component={DeleteAccountScreen} /></AppStack.Navigator></> : <AuthStack.Navigator screenOptions={{ headerShown: false, animation: 'slide_from_right' }}><AuthStack.Screen name="Login" component={LoginScreen} /><AuthStack.Screen name="ForgotPassword" component={ForgotPasswordScreen} /><AuthStack.Screen name="Privacy" component={PrivacyScreen} /><AuthStack.Screen name="Terms" component={TermsScreen} /></AuthStack.Navigator>}
  </NavigationContainer>;
}

const styles = StyleSheet.create({ splash: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }, splashLogo: { width: 92, height: 92, borderRadius: 26, backgroundColor: '#1F2937', alignItems: 'center', justifyContent: 'center', marginBottom: 18 }, splashLogoImg: { width: 62, height: 62, borderRadius: 16 }, brand: { fontSize: 30, fontWeight: '800', color: colors.text, letterSpacing: 0.3, textAlign: 'center' }, splashTag: { color: colors.muted, fontSize: 13.5, marginTop: 6, textAlign: 'center' } });