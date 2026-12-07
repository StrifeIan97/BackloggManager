import * as SplashScreen from 'expo-splash-screen';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

// Mantém a splash nativa visível até o vídeo estar pronto
SplashScreen.preventAutoHideAsync();

interface AnimatedSplashProps {
  onFinish: () => void;
}

export function AnimatedSplash({ onFinish }: AnimatedSplashProps) {
  const player = useVideoPlayer(require('../assets/images/splash.mp4'), (player) => {
    player.loop = false;
    player.muted = true; // Garante autoplay imediato no Android/iOS
    player.play();
  });

  useEffect(() => {
    // Esconde a splash nativa assim que o player começa a rodar
    const statusSub = player.addListener('statusChange', ({ status }) => {
      if (status === 'readyToPlay') {
        SplashScreen.hideAsync();
      }
    });

    // Quando o vídeo acabar, libera o aplicativo
    const endSub = player.addListener('playToEnd', () => {
      onFinish();
    });

    // Fallback de segurança caso o vídeo trave em algum aparelho
    const fallbackTimer = setTimeout(() => {
      SplashScreen.hideAsync();
      onFinish();
    }, 6000);

    return () => {
      statusSub.remove();
      endSub.remove();
      clearTimeout(fallbackTimer);
    };
  }, [player, onFinish]);

  return (
    <View style={styles.container}>
      <VideoView
        player={player}
        style={styles.video}
        contentFit="contain"
        nativeControls={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#0f172a',
    zIndex: 999,
    justifyContent: 'center',
    alignItems: 'center',
  },
  video: {
    width: '100%',
    height: '100%',
  },
});