// Transparent book-fold M for compact standalone uses, matching the wordmark.
export default function BrandMark({ size = 36, className = '' }: { size?: number; className?: string }) {
  return <img src="/brand/mate-mark-040.svg" width={size} height={size} alt="" aria-hidden="true"
    draggable={false} data-brand-mark="mate" className={`mate-brand-mark ${className}`} />
}
