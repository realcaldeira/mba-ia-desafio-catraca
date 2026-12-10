import React, { useState } from 'react';
import { apiRequest } from '../lib/api';

interface CheckInResponse {
  allowed: boolean;
  message: string;
}

interface EventCheckinFormProps {
  eventId: string;
  onCheckedIn: () => void | Promise<void>;
}

export function EventCheckinForm({ eventId, onCheckedIn }: EventCheckinFormProps) {
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<CheckInResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setResult(null);
    setError(null);
    try {
      const res = await apiRequest<CheckInResponse>(
        `/api/organizer/events/${eventId}/checkin`,
        { method: 'POST', body: JSON.stringify({ code }) }
      );
      setResult(res);
      await onCheckedIn();
    } catch {
      setError('Não foi possível validar o ingresso.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="card">
      <h2>Check-in de ingressos</h2>
      {result && (
        <div className={result.allowed ? 'alert-success' : 'alert-error'} role="status">
          {result.message}
        </div>
      )}
      {error && <div className="alert-error">{error}</div>}
      <form onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor="checkin-code">Código do ingresso</label>
          <input
            id="checkin-code"
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Digite o código do ingresso"
            required
          />
        </div>
        <button type="submit" className="btn" disabled={submitting}>
          {submitting ? 'Validando...' : 'Validar'}
        </button>
      </form>
    </div>
  );
}
