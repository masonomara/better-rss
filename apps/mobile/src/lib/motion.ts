import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

let reduced = false;

AccessibilityInfo.isReduceMotionEnabled().then((value) => {
  reduced = value;
});
AccessibilityInfo.addEventListener('reduceMotionChanged', (value) => {
  reduced = value;
});

export const reduceMotion = (): boolean => reduced;

export function useReduceMotion(): boolean {
  const [value, setValue] = useState(reduced);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setValue);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setValue);
    return () => subscription.remove();
  }, []);
  return value;
}
