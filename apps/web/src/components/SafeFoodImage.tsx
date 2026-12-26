'use client';

import { useEffect, useState } from 'react';
import { DEFAULT_FOOD_FALLBACK, getCuisineImage } from '@/lib/food-images';

interface SafeFoodImageProps {
  src: string;
  alt: string;
  cuisine?: string;
  className?: string;
  loading?: 'lazy' | 'eager';
}

/**
 * Food image component with guaranteed object-fit styling and a deliberate
 * local fallback if an image ever fails to load.
 */
export function SafeFoodImage({
  src,
  alt,
  cuisine,
  className = 'w-full h-full object-cover',
  loading = 'lazy',
}: SafeFoodImageProps) {
  const [currentSrc, setCurrentSrc] = useState(src || DEFAULT_FOOD_FALLBACK);

  useEffect(() => {
    setCurrentSrc(src || DEFAULT_FOOD_FALLBACK);
  }, [src]);

  function handleError() {
    const categoryFallback = cuisine ? getCuisineImage(cuisine) : DEFAULT_FOOD_FALLBACK;
    if (currentSrc !== categoryFallback) {
      setCurrentSrc(categoryFallback);
    } else if (currentSrc !== DEFAULT_FOOD_FALLBACK) {
      setCurrentSrc(DEFAULT_FOOD_FALLBACK);
    }
  }

  return (
    <img
      src={currentSrc}
      alt={alt}
      loading={loading}
      onError={handleError}
      className={className}
    />
  );
}
