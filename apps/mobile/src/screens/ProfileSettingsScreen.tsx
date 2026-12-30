import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import NativeDevice from '../../specs/NativeDevice.ts';
import { AppText } from '../components/AppText.tsx';
import { Avatar } from '../components/Avatar.tsx';
import { Field, PrimaryButton } from '../components/AuthParts.tsx';
import { useProfile, useSaveProfile } from '../data/profile.ts';
import type { RootStackParams } from '../navigation.tsx';
import { pressedOpacity, space, tapTarget } from '../theme/tokens.ts';
import { useTheme } from '../theme/useTheme.ts';

export function ProfileSettingsScreen({ navigation }: NativeStackScreenProps<RootStackParams, 'ProfileSettings'>) {
  const theme = useTheme();
  const profile = useProfile();
  const saveProfile = useSaveProfile();
  const [name, setName] = useState(() => profile.data?.preferred_name ?? '');
  const [avatarData, setAvatarData] = useState<string | null>(() => profile.data?.avatar_data ?? null);
  const nameDirty = useRef(false);
  const avatarDirty = useRef(false);

  useEffect(() => {
    if (!profile.isSuccess) return;
    if (!nameDirty.current) setName(profile.data?.preferred_name ?? '');
    if (!avatarDirty.current) setAvatarData(profile.data?.avatar_data ?? null);
  }, [profile.isSuccess, profile.data]);

  const pickPhoto = async () => {
    try {
      const picked = await NativeDevice.pickAvatar();
      if (picked !== null) {
        avatarDirty.current = true;
        setAvatarData(picked);
      }
    } catch {
      Alert.alert("Couldn't pick photo", 'Try again.');
    }
  };

  const save = async () => {
    try {
      await saveProfile.mutateAsync({
        preferred_name: name.trim() || null,
        avatar_data: avatarData,
      });
      navigation.goBack();
    } catch {
      Alert.alert("Couldn't save profile", 'Try again.');
    }
  };

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.avatarBlock}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Change photo"
          onPress={pickPhoto}
          style={({ pressed }) => (pressed ? { opacity: pressedOpacity } : null)}
        >
          <Avatar size={96} avatarData={avatarData} name={name} />
        </Pressable>
        {avatarData !== null ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              avatarDirty.current = true;
              setAvatarData(null);
            }}
            style={({ pressed }) => [styles.remove, pressed ? { opacity: pressedOpacity } : null]}
          >
            <AppText role="subheadline" tone="medium">
              Remove
            </AppText>
          </Pressable>
        ) : null}
      </View>
      <Field
        value={name}
        onChangeText={(value) => {
          nameDirty.current = true;
          setName(value);
        }}
        placeholder="Name"
        maxLength={50}
        autoCapitalize="words"
        autoCorrect
        returnKeyType="done"
        onSubmitEditing={save}
      />
      <PrimaryButton label="Save" busy={saveProfile.isPending} onPress={save} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.l },
  avatarBlock: { alignItems: 'center', marginTop: space.m, marginBottom: space.xl },
  remove: { minHeight: tapTarget, justifyContent: 'center', paddingHorizontal: space.m, marginTop: space.xs },
});
