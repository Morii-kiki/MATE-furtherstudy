import creator from '../data/creator.json'

/** A plain, selectable byline, not a tracking or copy-prevention overlay. */
export default function CreatorSignature() {
  return <span data-creator-signature className="inline-block whitespace-nowrap font-semibold tracking-wider">{creator.signature}</span>
}
