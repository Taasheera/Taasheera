import { useEffect, useRef, useState } from 'react'
import { ArrowIcon, MicrophoneIcon } from '../icons'

type Result = { isFinal: boolean; 0: { transcript: string } }
type Recognition = {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((event: { resultIndex: number; results: ArrayLike<Result> }) => void) | null
  onend: (() => void) | null
  onerror: ((event: { error?: string }) => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}
type SpeechWindow = Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition }

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

// A voice message, like on a messaging app: tap the microphone, talk, tap send. The browser turns the
// speech into text (no audio reaches Taasheera) and the text is sent to the assistant as the question.
// `children` is the normal typing row, shown whenever no voice message is being recorded.
export default function VoiceMessage({ onSend, disabled, children }:
  { onSend: (text: string) => void; disabled: boolean; children: React.ReactNode }) {
  const { SpeechRecognition, webkitSpeechRecognition } = window as SpeechWindow
  const Recognition = SpeechRecognition ?? webkitSpeechRecognition
  const current = useRef<Recognition | null>(null)
  const sendWhenDone = useRef(false)
  const finalText = useRef('')
  const [recording, setRecording] = useState(false)
  const [heard, setHeard] = useState('')
  const [seconds, setSeconds] = useState(0)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!recording) return
    const timer = window.setInterval(() => setSeconds(value => value + 1), 1000)
    return () => window.clearInterval(timer)
  }, [recording])
  useEffect(() => () => {
    const recognition = current.current
    if (recognition) { recognition.onresult = null; recognition.onend = null; recognition.onerror = null; recognition.abort() }
  }, [])

  function start() {
    if (!Recognition || current.current) return
    const recognition = new Recognition()
    recognition.lang = document.documentElement.lang === 'ar' ? 'ar' : navigator.language || 'en-US'
    recognition.continuous = true
    recognition.interimResults = true
    finalText.current = ''
    sendWhenDone.current = false
    recognition.onresult = event => {
      let interim = ''
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index]
        if (result.isFinal) finalText.current = `${finalText.current} ${result[0].transcript}`.trim()
        else interim += result[0].transcript
      }
      setHeard(`${finalText.current} ${interim}`.trim())
    }
    recognition.onerror = event => {
      if (event.error === 'no-speech' || event.error === 'aborted') return
      setError(event.error === 'not-allowed' ? 'Allow microphone access to send a voice message, or type instead.'
        : 'Voice messages are unavailable right now. You can type your question.')
    }
    recognition.onend = () => {
      current.current = null
      setRecording(false)
      setSeconds(0)
      const text = (finalText.current || '').trim()
      if (sendWhenDone.current && text) onSend(text.slice(0, 1000))
      else if (sendWhenDone.current) setError('We didn’t catch anything. Try again a little closer to the microphone.')
      setHeard('')
    }
    try {
      setError('')
      setHeard('')
      recognition.start()
      current.current = recognition
      setRecording(true)
    } catch {
      setError('Could not start the microphone. You can still type your question.')
    }
  }

  function finish(send: boolean) {
    const recognition = current.current
    if (!recognition) return
    sendWhenDone.current = send
    // Interim words count too: the traveler pressed send on what they see.
    if (send && heard && heard.length > finalText.current.length) finalText.current = heard
    if (send) recognition.stop()
    else recognition.abort()
  }

  if (!Recognition) return <>{children}</>
  return <div className="voice-message">
    {recording
      ? <div className="voice-recording" role="group" aria-label="Recording a voice message">
          <button type="button" className="button button-secondary assistant-icon-button voice-cancel" onClick={() => finish(false)}
            aria-label="Cancel voice message">✕</button>
          <div className="voice-live">
            <span className="voice-dot" aria-hidden="true" />
            <span className="voice-clock">{clock(seconds)}</span>
            <span className="voice-heard" aria-live="polite">{heard || 'Listening… speak your question'}</span>
          </div>
          <button type="button" className="button button-primary assistant-icon-button voice-send" onClick={() => finish(true)}
            aria-label="Send voice message" data-activity-id="assistant-voice-send"><ArrowIcon /></button>
        </div>
      : <div className="voice-idle">
          {children}
          <button type="button" className="button button-secondary assistant-icon-button voice-start" onClick={start}
            disabled={disabled} aria-label="Record a voice message" title="Record a voice message" data-activity-id="assistant-voice-start">
            <MicrophoneIcon />
          </button>
        </div>}
    {error && <p className="voice-error" role="status">{error}</p>}
  </div>
}
