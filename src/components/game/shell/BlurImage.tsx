import { useState, type ImgHTMLAttributes } from 'react';
import placeholders from '@/game/imagePlaceholders.json';

interface Props extends ImgHTMLAttributes<HTMLImageElement> {
  /** Fish or location id, used to find the tiny preview. */
  imageId: string;
}

/** An <img> that shows a 16px preview, blurred by upscaling, until the real file arrives. */
export default function BlurImage({ imageId, style, onLoad, ...img }: Props) {
  const [loaded, setLoaded] = useState(false);
  const preview = (placeholders as Record<string, string>)[imageId];
  const fit = /\bobject-cover\b/.test(img.className ?? '') ? 'cover' : 'contain';

  return (
    <img
      {...img}
      onLoad={e => { setLoaded(true); onLoad?.(e); }}
      style={loaded || !preview ? style : {
        ...style,
        backgroundImage: `url("${preview}")`,
        backgroundSize: fit,
        backgroundPosition: 'center',
        backgroundRepeat: 'no-repeat',
      }}
    />
  );
}
