import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ApiError,
  apiRequest,
  formatBrl,
  formatDateTimeBr,
  parseBrlInputToCents,
  translateEventStatus
} from '../lib/api';

export interface OrganizerEvent {
  id: string;
  name: string;
  startsAt: string;
  location: string;
  capacity: number;
  priceCents: number;
  status: 'draft' | 'published' | 'cancelled';
  occupiedSeats: number;
  availableSeats: number;
}

export function OrganizerEventsPage() {
  const [events, setEvents] = useState<OrganizerEvent[]>([]);
  const [name, setName] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [location, setLocation] = useState('');
  const [capacity, setCapacity] = useState('10');
  const [price, setPrice] = useState('50,00');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);

  async function loadEvents() {
    try {
      const res = await apiRequest<{ events: OrganizerEvent[] }>('/api/organizer/events');
      setEvents(res.events);
      setListError(null);
    } catch {
      setListError('Não foi possível carregar seus eventos. Recarregue a página para tentar de novo.');
    }
  }

  useEffect(() => {
    void loadEvents();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const parsedDate = new Date(startsAt);
    const priceCents = parseBrlInputToCents(price);
    const parsedCapacity = Number(capacity);

    if (Number.isNaN(parsedDate.getTime())) {
      setError('Data e hora inválidas.');
      return;
    }

    try {
      const res = await apiRequest<{ event: OrganizerEvent }>('/api/organizer/events', {
        method: 'POST',
        body: JSON.stringify({
          name,
          startsAt: parsedDate.toISOString(),
          location,
          capacity: parsedCapacity,
          priceCents
        })
      });
      setName('');
      setStartsAt('');
      setLocation('');
      setSuccess(`Evento "${res.event.name}" criado como rascunho.`);
      await loadEvents();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'starts_at_must_be_future') {
        setError('A data de início deve estar no futuro.');
      } else {
        setError('Verifique os dados informados (nome, data futura, local, lotação >= 1 e preço > 0).');
      }
    }
  }

  return (
    <div>
      <h1>Área do organizador</h1>

      <div className="card">
        <h2>Criar evento</h2>
        {error && <div className="alert-error">{error}</div>}
        {success && <div className="alert-success">{success}</div>}
        <form onSubmit={handleCreate}>
          <div className="field">
            <label htmlFor="evt-name">Nome do evento</label>
            <input
              id="evt-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="evt-starts-at">Data e hora de início</label>
            <input
              id="evt-starts-at"
              type="datetime-local"
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="evt-location">Local</label>
            <input
              id="evt-location"
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="evt-capacity">Lotação</label>
            <input
              id="evt-capacity"
              type="number"
              min={1}
              step={1}
              value={capacity}
              onChange={(e) => setCapacity(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="evt-price">Preço (R$)</label>
            <input
              id="evt-price"
              type="text"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              required
            />
          </div>
          <button type="submit" className="btn">
            Criar evento
          </button>
        </form>
      </div>

      <h2>Meus eventos</h2>
      {listError && <div className="alert-error">{listError}</div>}
      {events.length === 0 && !listError ? (
        <div className="card">
          <p>Você ainda não criou nenhum evento.</p>
        </div>
      ) : (
        <div className="grid">
          {events.map((event) => (
            <div key={event.id} className="card">
              <h3>{event.name}</h3>
              <p>
                <span className="badge">{translateEventStatus(event.status)}</span>
              </p>
              <p>ID: {event.id}</p>
              <p>Data: {formatDateTimeBr(event.startsAt)}</p>
              <p>Local: {event.location}</p>
              <p>Lotação: {event.capacity}</p>
              <p>Preço: {formatBrl(event.priceCents)}</p>
              <Link to={`/organizer/events/${event.id}`} className="btn">
                Gerenciar evento
              </Link>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
