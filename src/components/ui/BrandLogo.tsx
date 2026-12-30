import { useState } from 'react';
import { cn } from '../../utils/format';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function BrandLogo({ size = 'md', className }: BrandLogoProps) {
  const [src, setSrc] = useState('/logo.png');
  const [failed, setFailed] = useState(false);

  const sizeClass =
    size === 'sm' ? 'h-7 w-7' : size === 'lg' ? 'h-12 w-12' : 'h-9 w-9';

  if (failed) {
    return (
      <div
        className={cn(
          sizeClass,
          'flex shrink-0 items-center justify-center rounded-lg bg-red-600 text-xs font-bold tracking-tight text-white',
          className
        )}
        aria-label="Legendary One"
      >
        L1
      </div>
    );
  }

  return (
    <img
      src={src}
      alt="Legendary One"
      className={cn(sizeClass, 'shrink-0 rounded-lg bg-white object-contain p-0.5', className)}
      onError={() => {
        if (src === '/logo.png') {
          setSrc('https://www.legendaryone.in/logo.png');
        } else {
          setFailed(true);
        }
      }}
    />
  );
}
