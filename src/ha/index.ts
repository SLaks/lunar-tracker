import './lunar-tracker-card';
import './lunar-tracker-card-editor';

export { LunarTrackerCard, loadLunarMapEngine } from './lunar-tracker-card';
export { LunarTrackerCardEditor } from './lunar-tracker-card-editor';
export * from './card-config';

interface CustomCardRegistryEntry {
  type: string;
  name: string;
  description: string;
  preview?: boolean;
  documentationURL?: string;
}

declare global {
  interface Window {
    customCards?: CustomCardRegistryEntry[];
  }
}

if (typeof window !== 'undefined') {
  window.customCards = window.customCards ?? [];
  const alreadyRegistered = window.customCards.some(
    (card) => card.type === 'lunar-tracker-card'
  );
  if (!alreadyRegistered) {
    window.customCards.push({
      type: 'lunar-tracker-card',
      name: 'Lunar Tracker Card',
      description:
        '3D lunar sightline, phase, and building-obstruction map lazily loaded on render.',
      preview: true,
    });
  }
}
