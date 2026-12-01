import { useState } from 'react'
import { Link } from 'react-router'
import { destinations } from '../content'
import { useText } from '../i18n/language'
import { createAccountPath } from '../paths'
import {
  CHECKED_ON, OFFICIAL_CHECKERS, PASSPORTS, PERMIT_NAMES, STAY_LIMITS, visaNeed, type DestinationId, type Need,
} from './requirements'
import './visaChecker.css'

const TONE: Record<Need, 'danger' | 'warn' | 'ok' | 'info'> = {
  visa: 'danger', evisa: 'warn', eta: 'warn', check: 'info', free: 'ok', home: 'ok',
}

function verdict(need: Need, destination: DestinationId, place: string, visa: string) {
  const stay = STAY_LIMITS[destination]
  switch (need) {
    case 'visa':
      return { title: 'You need a visa', body: `Apply for the ${visa} before you travel to ${place}. Taasheera can prepare this application with you.` }
    case 'evisa':
      return { title: `Apply online for the ${PERMIT_NAMES[destination] ?? 'e-Visa'}`, body: `You need permission to visit ${place}, but you apply for it online before you fly.` }
    case 'eta':
      return { title: 'No visa, but apply for a travel permit', body: `You don't need a visa for a short tourist visit${stay ? ` (${stay})` : ''}, but you need an approved ${PERMIT_NAMES[destination] ?? 'electronic travel authorisation'} before you board.` }
    case 'free':
      return { title: 'No visa needed', body: `You can visit ${place} as a tourist without a visa${stay ? `, ${stay}` : ''}. Your passport must still be valid for your stay.` }
    case 'home':
      return { title: 'No visa needed', body: `Your passport already lets you live and travel freely in ${place}.` }
    case 'check':
      return { title: 'It depends on your situation', body: `Some travelers with this passport can apply online or travel visa-free (for example with a valid US, UK or Schengen visa), and others need a ${visa}. Check the official rules below.` }
  }
}

// Passport + destination → whether a short tourist trip needs a visa. Public, works signed out.
export default function VisaChecker({ signedIn }: { signedIn: boolean }) {
  const text = useText()
  const [passport, setPassport] = useState('')
  const [destination, setDestination] = useState<DestinationId | ''>('')
  const need = passport && destination ? visaNeed(passport, destination) : null
  const place = destination ? text.destinations[destination].name : ''
  const visa = destination ? text.destinations[destination].visa : ''
  const result = need && destination ? verdict(need, destination, place, visa) : null
  const guide = destinations.find(item => item.id === destination)?.guide
  const checker = destination ? OFFICIAL_CHECKERS[destination] : null

  return (
    <div className="visa-checker card">
      <div className="visa-checker-fields">
        <label>
          <span>My passport is from</span>
          <select value={passport} onChange={event => setPassport(event.target.value)} data-activity-id="visa-check-passport">
            <option value="">Choose a country</option>
            {PASSPORTS.map(item => <option key={item.code} value={item.code}>{item.name}</option>)}
          </select>
        </label>
        <span className="visa-checker-arrow" aria-hidden="true">→</span>
        <label>
          <span>I want to visit</span>
          <select value={destination} onChange={event => setDestination(event.target.value as DestinationId | '')} data-activity-id="visa-check-destination">
            <option value="">Choose a destination</option>
            {destinations.map(item => <option key={item.id} value={item.id}>{text.destinations[item.id].name}</option>)}
          </select>
        </label>
      </div>

      <div className="visa-checker-result" aria-live="polite">
        {result && need ? (
          <div className={`visa-verdict visa-verdict--${TONE[need]}`}>
            <p className="visa-verdict-title">{result.title}</p>
            <p>{result.body}</p>
            <div className="visa-verdict-actions">
              {(need === 'visa' || need === 'check') && (signedIn
                ? <Link to="/apply" className="button button-primary" data-activity-id="visa-check-start">Start my application</Link>
                : <Link to={createAccountPath} reloadDocument className="button button-primary" data-activity-id="visa-check-start">Create a free account to apply</Link>)}
              {guide && <Link to={`/visas/${guide}`} className="button button-secondary" data-activity-id="visa-check-guide">Read the {place} guide</Link>}
              {checker && <a href={checker.url} target="_blank" rel="noreferrer" className="visa-verdict-official">{checker.label} ↗</a>}
            </div>
          </div>
        ) : (
          <p className="visa-checker-empty">
            {passport && destination ? 'We don’t have this passport in our list yet. Use the official checker for your destination.' : 'Pick your passport and destination to see what you need for a short tourist trip.'}
          </p>
        )}
      </div>
      <p className="visa-checker-note">For short tourist visits. Rules checked on {CHECKED_ON} and they change often: always confirm on the official site before you book. Not legal or immigration advice.</p>
    </div>
  )
}
