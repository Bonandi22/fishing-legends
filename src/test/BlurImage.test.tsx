import { describe, expect, it } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import BlurImage from '@/components/game/shell/BlurImage';
import placeholders from '@/game/imagePlaceholders.json';
import { FISH_IMAGES } from '@/game/fishImages';

describe('BlurImage', () => {
  it('shows the preview only until the image loads', () => {
    render(<BlurImage imageId="tilapia" src="/x.png" alt="Tilápia" />);
    const img = screen.getByAltText('Tilápia');
    expect(img.style.backgroundImage).toContain('data:image/webp');
    fireEvent.load(img);
    expect(img.style.backgroundImage).toBe('');
  });

  // Fails when a fish image is added without running scripts/generate-image-placeholders.mjs
  it('has a preview for every fish image', () => {
    expect(Object.keys(FISH_IMAGES).filter(id => !(id in placeholders))).toEqual([]);
  });
});
