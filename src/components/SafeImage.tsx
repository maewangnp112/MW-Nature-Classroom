import React, { useEffect, useState } from 'react';
import { Mountain } from 'lucide-react';
import { isSafeHttpUrl } from '../types/park';

interface SafeImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
  onLoad?: () => void;
}

export const SafeImage: React.FC<SafeImageProps> = ({
  src,
  alt,
  className = 'w-full h-full object-cover',
  fallbackTitle,
  onLoad,
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const validSrc = src && isSafeHttpUrl(src) && !failed ? src : null;

  if (!validSrc) {
    return (
      <div
        className="w-full h-full min-h-48 bg-gradient-to-br from-[#EBE6DF] via-[#F5F2EB] to-[#E2DDD3] flex flex-col items-center justify-center p-6 text-center text-stone-600"
        role="img"
        aria-label={alt}
      >
        <Mountain className="w-8 h-8 text-[#14532D]/60 mb-2" />
        <p className="text-xs font-medium text-stone-700 max-w-xs">
          {fallbackTitle || alt}
        </p>
      </div>
    );
  }

  return (
    <img
      src={validSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onLoad={onLoad}
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
