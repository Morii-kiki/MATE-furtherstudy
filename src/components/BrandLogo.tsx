// The book-fold M is the first letter of MATE, not a separate badge.
export default function BrandLogo({ compact = false, large = false, className = '' }: { compact?: boolean; large?: boolean; className?: string }) {
  const width = large ? 124 : compact ? 85 : 101
  const height = large ? 32 : compact ? 22 : 26
  return <span className={`mate-brand-logo${compact ? ' is-compact' : ''}${large ? ' is-large' : ''} ${className}`}
    data-brand-logo="mate-learning" role="img" aria-label="MATE 追求 坚持">
    <img src="/brand/mate-wordmark-040.svg" width={width} height={height} alt="" aria-hidden="true"
      draggable={false} data-brand-wordmark="mate" />
    <span className="mate-brand-study">追求 坚持</span>
  </span>
}
