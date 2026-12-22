import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest, formatBrl, formatDateTimeBr } from '../lib/api';

export interface PublicEvent {
  id: string;
  name: string;
  startsAt: string;
  location: string;
  capacity: number;
  priceCents: number;
  availableSeats: number;
}

export function ShowcasePage() {
  const [events, setEvents] = useState<PublicEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    apiRequest<{ events: PublicEvent[] }>('/api/events')
      .then((res) => setEvents(res.events))
      .catch(() => setLoadFailed(true))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div>
      <h1>Eventos disponíveis</h1>
      {loading ? (
        <p>Carregando eventos...</p>
      ) : loadFailed ? (
        <div className="alert-error">
          Não foi possível carregar os eventos. Recarregue a página para tentar de novo.
        </div>
      ) : events.length === 0 ? (
        <div className="card">
          <p>Nenhum evento publicado no momento.</p>
        </div>
      ) : (
        <div className="grid">
          {events.map((event) => (
            <div key={event.id} className="card">
              <h2>{event.name}</h2>
              <p>Data: {formatDateTimeBr(event.startsAt)}</p>
              <p>Local: {event.location}</p>
              <p>Preço: {formatBrl(event.priceCents)}</p>
              <p>
                {event.availableSeats > 0
                  ? `Vagas disponíveis: ${event.availableSeats}`
                  : 'Ingressos esgotados'}
              </p>
              <Link to={`/events/${event.id}`} className="btn">
                Ver evento
              </Link>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
