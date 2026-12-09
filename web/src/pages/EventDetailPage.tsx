import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { apiRequest, formatBrl, formatDateTimeBr } from '../lib/api';
import { PublicEvent } from './ShowcasePage';

export function EventDetailPage() {
  const { eventId } = useParams();
  const [event, setEvent] = useState<PublicEvent | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!eventId) return;
    apiRequest<{ event: PublicEvent }>(`/api/events/${eventId}`)
      .then((res) => setEvent(res.event))
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));
  }, [eventId]);

  if (loading) return <p>Carregando...</p>;
  if (notFound || !event) {
    return (
      <div className="card">
        <h1>Evento indisponível</h1>
        <p>Este evento não foi encontrado ou não está publicado.</p>
      </div>
    );
  }

  return (
    <div className="card">
      <h1>{event.name}</h1>
      <p>Data: {formatDateTimeBr(event.startsAt)}</p>
      <p>Local: {event.location}</p>
      <p>Preço: {formatBrl(event.priceCents)}</p>
      <p>
        {event.availableSeats > 0
          ? `Vagas disponíveis: ${event.availableSeats}`
          : 'Ingressos esgotados'}
      </p>
    </div>
  );
}
