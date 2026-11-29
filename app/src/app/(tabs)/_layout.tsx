import Feather from '@expo/vector-icons/Feather'
import * as Haptics from 'expo-haptics'
import { Tabs } from 'expo-router'
import { StyleSheet } from 'react-native'
import { useT } from '@/lib/prefs'
import { fonts, usePalette } from '@/lib/theme'

export default function TabsLayout() {
  const p = usePalette()
  const t = useT()
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: p.ink,
        tabBarInactiveTintColor: p.inkFaint,
        tabBarStyle: { backgroundColor: p.paper, borderTopColor: p.lineStrong, borderTopWidth: StyleSheet.hairlineWidth, height: 64, paddingTop: 6 },
        tabBarLabelStyle: { fontFamily: fonts.medium, fontSize: 11 },
        sceneStyle: { backgroundColor: p.paper },
      }}
      screenListeners={{ tabPress: () => Haptics.selectionAsync().catch(() => {}) }}
    >
      <Tabs.Screen name="index" options={{ title: t('home'), tabBarIcon: ({ color }) => <Feather name="home" size={22} color={String(color)} /> }} />
      <Tabs.Screen name="activity" options={{ title: 'Activity', tabBarIcon: ({ color }) => <Feather name="list" size={22} color={String(color)} /> }} />
      <Tabs.Screen name="agent" options={{ title: t('agentTab'), tabBarIcon: ({ color }) => <Feather name="zap" size={22} color={String(color)} /> }} />
      <Tabs.Screen name="settings" options={{ title: t('settings'), tabBarIcon: ({ color }) => <Feather name="settings" size={22} color={String(color)} /> }} />
    </Tabs>
  )
}
