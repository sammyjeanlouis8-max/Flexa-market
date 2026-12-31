import { Feather } from '@expo/vector-icons';
import { useAuth } from '@/context/AuthContext';
import { useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Linking,
  PermissionsAndroid,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import WebView from 'react-native-webview';
import {
  ANDROID_UA_SUFFIX,
  IOS_UA_SUFFIX,
  nativeDigitalDevisPath,
  classifyWebUrl,
  platformBridgeScript,
} from '@/security/webviewPolicy';

const BLOCK_CONTEXT_MENU_SCRIPT = `
(function() {
  if (window.__flexaCtxBlocked) return;
  window.__flexaCtxBlocked = true;
  document.addEventListener('contextmenu', function(e) { e.preventDefault(); return false; }, true);
})();
true;
`;

// Inject the native-app JWT token into the web page's localStorage and cookie
// so the Messages component knows which messages belong to the current user.
export function makeTokenScript(token: string | null): string {
  const bridge = platformBridgeScript(Platform.OS);
  if (!token) return bridge;
  const encodedToken = JSON.stringify(token);
  return `(function(){try{if(location.protocol!=="https:"||!(location.hostname==="flexa-boost-qa-948-1230-8ml4x.ondigitalocean.app"))return;window.__flexaPlatform=${JSON.stringify(Platform.OS === 'android' ? 'android' : 'ios')};localStorage.setItem("flexamarket_token",${encodedToken});document.cookie="fm_token="+encodeURIComponent(${encodedToken})+"; path=/; SameSite=Lax";try{sessionStorage.setItem("flexamarket_token",${encodedToken});}catch(e){}}catch(e){}})();true;`;
}

interface SafeWebViewProps {
  uri: string;
  /** Show a native back button header. Default: true. Pass false for tab screens. */
  showBack?: boolean;
}

// SafeAreaView edges:
//   iOS   — 'top': content starts below notch / Dynamic Island.
//   Android — 'top': content starts below the status bar (needed for the native header).
function isolatedQaUri(uri: string): string {
  try {
    const u = new URL(uri);
    if (u.protocol !== 'https:') return 'about:blank';
    if (u.hostname === 'flexamarket.com' || u.hostname === 'www.flexamarket.com') u.hostname = 'flexa-boost-qa-948-1230-8ml4x.ondigitalocean.app';
    if (u.hostname !== 'flexa-boost-qa-948-1230-8ml4x.ondigitalocean.app' || u.username || u.password || u.port) return 'about:blank';
    return u.toString();
  } catch { return 'about:blank'; }
}

const SAFE_EDGES: ('top' | 'bottom' | 'left' | 'right')[] = ['top'];

export default function SafeWebView({ uri, showBack = true }: SafeWebViewProps) {
  const router = useRouter();
  const { token, isLoading: authLoading } = useAuth();
  const webRef = useRef<any>(null);
  const [loading, setLoading] = useState(true);
  const [canGoBack, setCanGoBack] = useState(false);
  const audioPermissionRequestedRef = useRef(false);

  const requestAudioPermissionForMessages = async (url: string) => {
    if (audioPermissionRequestedRef.current) return;
    try {
      const pathname = new URL(url).pathname;
      if (!pathname.startsWith('/messages') && !pathname.startsWith('/chat')) return;

      if (Platform.OS === 'android') {
        const alreadyGranted = await PermissionsAndroid.check(
          PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
        );
        if (alreadyGranted) {
          audioPermissionRequestedRef.current = true;
          return;
        }
        audioPermissionRequestedRef.current = true;
        await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
          {
            title: 'Pèmèt anrejistreman vwa',
            message: 'Flexa Market bezwen mikro a pou voye mesaj vwa.',
            buttonPositive: 'Pèmèt',
            buttonNegative: 'Pa kounye a',
          },
        );
        return;
      }

      // iOS — request via expo-av so NSMicrophoneUsageDescription is honored.
      if (Platform.OS === 'ios') {
        audioPermissionRequestedRef.current = true;
        const { Audio } = await import('expo-av');
        await Audio.requestPermissionsAsync();
      }
    } catch {
      audioPermissionRequestedRef.current = false;
    }
  };

  const handleBack = () => {
    if (canGoBack) {
      webRef.current?.goBack();
    } else {
      router.back();
    }
  };

  // Android hardware back button — mirror the same logic
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (canGoBack) {
        webRef.current?.goBack();
        return true;
      }
      return false; // let Expo Router pop the stack
    });
    return () => sub.remove();
  }, [canGoBack]);

  // Safety net: if the WebView finishes loading before the auth token arrives
  // (race condition), re-inject the token as soon as it becomes available.
  useEffect(() => {
    if (token && webRef.current) {
      webRef.current.injectJavaScript(makeTokenScript(token));
    }
  }, [token]);

  useEffect(() => {
    void requestAudioPermissionForMessages(uri);
  }, [uri]);

  // Wait for AsyncStorage to finish loading the token before mounting the WebView.
  // This ensures injectedJavaScriptBeforeContentLoaded always receives the real token,
  // not null — which is what caused all messages to appear on the left (isMe = false).
  if (authLoading) {
    return (
      <SafeAreaView style={styles.container} edges={showBack ? SAFE_EDGES : []}>
        {showBack && (
          <View style={styles.header}>
            <Pressable
              onPress={() => router.back()}
              style={styles.backBtn}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              accessibilityRole='button'
              accessibilityLabel='Retounen'
            >
              <Feather name='chevron-left' size={26} color='#F97316' />
            </Pressable>
          </View>
        )}
        <View style={styles.loader}>
          <ActivityIndicator size='large' color='#F97316' />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={showBack ? SAFE_EDGES : []}>
      {/* Native back button — only shown for non-tab screens */}
      {showBack && (
        <View style={styles.header}>
          <Pressable
            onPress={handleBack}
            style={styles.backBtn}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            accessibilityRole='button'
            accessibilityLabel='Retounen'
          >
            <Feather name='chevron-left' size={26} color='#F97316' />
          </Pressable>
        </View>
      )}

      {loading && (
        <View style={styles.loader}>
          <ActivityIndicator size='large' color='#F97316' />
        </View>
      )}
      <WebView
        ref={webRef}
        source={{ uri: isolatedQaUri(uri) }}
        style={styles.webview}
        javaScriptEnabled
        domStorageEnabled
        sharedCookiesEnabled
        injectedJavaScriptBeforeContentLoaded={makeTokenScript(token)}
        injectedJavaScript={BLOCK_CONTEXT_MENU_SCRIPT}
        injectedJavaScriptForMainFrameOnly
        thirdPartyCookiesEnabled
        allowsInlineMediaPlayback
        allowsFullscreenVideo
        allowsBackgroundMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        originWhitelist={['https://*']}
        mixedContentMode='never'
        overScrollMode='never'
        applicationNameForUserAgent={
          Platform.OS === 'android' ? ANDROID_UA_SUFFIX : IOS_UA_SUFFIX
        }
        onNavigationStateChange={(state) => {
          setCanGoBack(state.canGoBack);
          void requestAudioPermissionForMessages(state.url);
        }}
        onLoadStart={() => setLoading(true)}
        onLoadEnd={() => setLoading(false)}
        onError={() => setLoading(false)}
        onHttpError={() => setLoading(false)}
        onShouldStartLoadWithRequest={(request) => {
          const url = request.url;
          const nativeDevis = nativeDigitalDevisPath(url);
          if (nativeDevis) { router.push(nativeDevis as any); return false; }
          const route = classifyWebUrl(url);
          if (route === 'stripe') {
            setTimeout(() => router.push('/stripe-checkout?url=' + encodeURIComponent(url)), 0);
            return false;
          }
          // MonCash / wallet hosts classify as blocked — never load in store WebViews.
          if (route === 'flexa') return true;
          if (route === 'external') Linking.openURL(url).catch(() => {});
          return false;
        }}
        onOpenWindow={(syntheticEvent) => {
          const targetUrl = (syntheticEvent.nativeEvent as any)?.targetUrl ?? '';
          const nativeDevis = nativeDigitalDevisPath(targetUrl);
          if (nativeDevis) { router.push(nativeDevis as any); return; }
          const route = classifyWebUrl(targetUrl);
          if (route === 'stripe') {
            router.push('/stripe-checkout?url=' + encodeURIComponent(targetUrl));
          } else if (route === 'flexa') {
            webRef.current?.injectJavaScript(
              `window.location.href=${JSON.stringify(targetUrl)};true;`,
            );
          } else if (route === 'external') {
            Linking.openURL(targetUrl).catch(() => {});
          }
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  header: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    backgroundColor: '#0F172A',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#1e293b',
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  webview: {
    flex: 1,
  },
  loader: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
});
