import Image from 'next/image';
import { withBasePath } from '@/lib/routes';

export function BrandWordmark({ alt, className }: { alt: string; className?: string }) {
  return (
    <Image
      src={withBasePath('/stopover-wordmark.svg')}
      alt={alt}
      width={1434}
      height={338}
      unoptimized
      className={className}
    />
  );
}
