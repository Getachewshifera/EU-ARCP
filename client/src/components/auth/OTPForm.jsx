// Purpose: Form for entering a one-time verification code.
import { useRef } from 'react'
import './OTPForm.css'

function OTPForm({ id, label, value, onChange, disabled = false, autoFocus = false }) {
  const inputs = useRef([])
  const digits = Array.from({ length: 6 }, (_, index) => value[index] || '')

  function updateDigit(index, inputValue) {
    const entered = inputValue.replace(/\D/g, '').slice(0, 6)
    if (!entered) {
      const next = digits.slice()
      next[index] = ''
      onChange(next)
      return
    }

    const next = digits.slice()
    entered.split('').forEach((digit, offset) => {
      if (index + offset < next.length) next[index + offset] = digit
    })
    onChange(next)
    inputs.current[Math.min(index + entered.length, next.length - 1)]?.focus()
  }

  function handleKeyDown(index, event) {
    if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault()
      inputs.current[index - 1]?.focus()
    } else if (event.key === 'ArrowRight' && index < digits.length - 1) {
      event.preventDefault()
      inputs.current[index + 1]?.focus()
    } else if (event.key === 'Backspace' && !digits[index] && index > 0) {
      event.preventDefault()
      const next = digits.slice()
      next[index - 1] = ''
      onChange(next)
      inputs.current[index - 1]?.focus()
    }
  }

  function handlePaste(event) {
    event.preventDefault()
    const pasted = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, digits.length)
    if (!pasted) return
    onChange([...pasted, ...Array(digits.length - pasted.length).fill('')])
    inputs.current[Math.min(pasted.length, digits.length - 1)]?.focus()
  }

  return (
    <fieldset className="otp-code-fieldset" disabled={disabled}>
      <legend className="form-label">{label}</legend>
      <div aria-label={label} className="otp-code-inputs" role="group">
        {digits.map((digit, index) => (
          <input
            aria-label={`${label} ${index + 1} of ${digits.length}`}
            autoComplete={index === 0 ? 'one-time-code' : 'off'}
            autoFocus={index === 0 && autoFocus}
            className="form-control otp-code-input"
            id={`${id}-${index + 1}`}
            inputMode="numeric"
            key={`${id}-${index}`}
            onChange={(event) => updateDigit(index, event.currentTarget.value)}
            onFocus={(event) => event.currentTarget.select()}
            onKeyDown={(event) => handleKeyDown(index, event)}
            onPaste={handlePaste}
            pattern="[0-9]*"
            ref={(element) => { inputs.current[index] = element }}
            required
            type="text"
            value={digit}
          />
        ))}
      </div>
    </fieldset>
  )
}

export default OTPForm
