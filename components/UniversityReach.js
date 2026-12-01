'use client'

import { marketRegion } from '@/lib/market-regions.mjs'

export function MarketScope({ campusId, value, onChange }) {
  if (!marketRegion(campusId)) return null
  return <div className="my-5">
    <div role="group" aria-label="Browse universities" className="flex flex-wrap gap-2">
      {[['campus', 'My university'], ['region', 'Georgia universities']].map(([scope, label]) => (
        <button key={scope} type="button" aria-pressed={value === scope} onClick={() => onChange(scope)}
          className={`px-4 py-2.5 rounded-xl border text-sm font-semibold transition-colors ${value === scope ? 'bg-primary-dark text-white border-primary-dark' : 'bg-surface text-text-primary border-border hover:border-primary'}`}>
          {label}
        </button>
      ))}
    </div>
    {value === 'region' && <p className="mt-2 text-sm text-text-secondary">Your campus plus listings shared by Emory, Georgia Tech, UGA, Georgia State, Kennesaw State and SCAD. Check the seller’s campus and agree on pickup before traveling.</p>}
  </div>
}

export function AudiencePicker({ campusId, value, onChange, disabled = false }) {
  if (!marketRegion(campusId)) return null
  return <fieldset disabled={disabled} className="mt-8 border-t border-border pt-6">
    <legend className="float-left w-full text-lg font-semibold text-text-primary mb-2">Who can see this listing?</legend>
    <p className="clear-both text-sm text-text-secondary mb-4">Choose where to sell. Your university stays on the listing so buyers know where you are.</p>
    <div className="grid gap-3 sm:grid-cols-2">
      {[['campus', 'My university only', 'Visible to verified accounts at your university.'], ['region', 'Georgia universities', 'Also reach Emory, Georgia Tech, UGA, Georgia State, Kennesaw State and SCAD.']].map(([audience, label, detail]) => (
        <label key={audience} className={`flex items-start gap-3 rounded-xl border-2 p-4 cursor-pointer ${value === audience ? 'border-primary bg-primary/5' : 'border-border bg-surface'}`}>
          <input type="radio" name="listing-audience" value={audience} checked={value === audience} onChange={() => onChange(audience)} className="mt-1 accent-green-700" />
          <span><span className="block text-sm font-semibold text-text-primary">{label}</span><span className="block mt-1 text-xs text-text-secondary">{detail}</span></span>
        </label>
      ))}
    </div>
    {value === 'region' && <p className="mt-3 text-sm text-text-secondary">Arrange a public pickup location together. Sharing across universities does not include delivery.</p>}
  </fieldset>
}
