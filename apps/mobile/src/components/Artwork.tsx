import { useState } from 'react';
import { Image, View } from 'react-native';
import type { ItemCard } from '../lib/api.ts';
import { placeholderColor } from '../theme/tokens.ts';

export function Artwork({
  card,
  size,
  radius,
}: {
  card: Pick<ItemCard, 'image_url' | 'feed_image_url' | 'feed_title'>;
  size: number;
  radius: number;
}) {
  const uri = card.image_url ?? card.feed_image_url;
  const [failed, setFailed] = useState<string | null>(null);
  const box = { width: size, height: size, borderRadius: radius };
  if (uri && failed !== uri)
    return <Image accessibilityIgnoresInvertColors source={{ uri }} style={box} onError={() => setFailed(uri)} />;
  return <View style={[box, { backgroundColor: placeholderColor(card.feed_title) }]} />;
}
