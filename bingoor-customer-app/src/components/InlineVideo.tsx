import { Ionicons } from '@react-native-vector-icons/ionicons/static';
import React from 'react';
import { Linking, Pressable, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { colors, ms, radius, space, themed } from '../theme';
import { Txt } from '../ui/Text';
import { videoSource } from './ProductVideo';

/** A video at the top of a page (YouTube / Vimeo link or an uploaded file) with a "More videos" link under it. */
export function InlineVideo({ url, moreUrl }: { url?: string; moreUrl?: string }) {
  const v = videoSource(url);
  const src = v?.src.replace('autoplay=1', 'autoplay=0');
  const html = v
    ? `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;background:#000}video,iframe{width:100%;height:100%;border:0}</style></head><body>${
        v.kind === 'file' ? `<video src="${src}" controls playsinline></video>` : `<iframe src="${src}" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`
      }</body></html>`
    : '';
  return (
    <View>
      {v ? (
        <View style={styles.frame}>
          <WebView originWhitelist={['*']} source={{ html }} allowsInlineMediaPlayback mediaPlaybackRequiresUserAction javaScriptEnabled style={styles.web} />
        </View>
      ) : (
        <View style={[styles.frame, styles.empty]}>
          <Ionicons name="play-circle-outline" size={ms(44)} color="#FFFFFF" />
          <Txt variant="bodySm" center style={{ color: '#FFFFFF', marginTop: space.xs }}>
            Video coming soon
          </Txt>
        </View>
      )}
      {moreUrl ? (
        <Pressable accessibilityRole="link" onPress={() => Linking.openURL(moreUrl).catch(() => undefined)} style={({ pressed }) => [styles.more, pressed && { opacity: 0.7 }]}>
          <Ionicons name="logo-youtube" size={ms(18)} color={colors.danger} />
          <Txt variant="label" style={{ color: colors.brand }}>
            More videos
          </Txt>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = themed(() => ({
  frame: { width: '100%', aspectRatio: 16 / 9, borderRadius: radius.md, overflow: 'hidden', backgroundColor: '#000' },
  web: { flex: 1, backgroundColor: '#000' },
  empty: { alignItems: 'center', justifyContent: 'center' },
  more: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xs, paddingVertical: ms(10) },
}));
