import { useEffect, useState } from 'react';
import { apiRequest, formatBrl, formatDateTimeBr } from '../lib/api';

type TicketStatus =
  | 'pending'
  | 'confirmed'
  | 'declined'
  | 'cancelled'
  | 'refunded';

interface UserTicket {
  ticketId: string;
  code: string;
  status: TicketStatus;
  priceCents: number;
  checkedIn: boolean;
  createdAt: string;
  event: {
    id: string;
    name: string;
    startsAt: string;
    location: string;
    status: 'draft' | 'published' | 'cancelled';
  };
}

function translateTicketStatus(status: TicketStatus): string {
  switch (status) {
    case 'pending':
      return 'pendente';
    case 'confirmed':
      return 'confirmado';
    case 'declined':
      return 'recusado';
    case 'cancelled':
      return 'cancelado';
    case 'refunded':
      return 'estornado';
  }
}

export function MyTicketsPage() {
  const [tickets, setTickets] = useState<UserTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiRequest<{ tickets: UserTicket[] }>('/api/my-tickets')
      .then((res) => setTickets(res.tickets))
      .catch(() => setError('Não foi possível carregar seus ingressos.'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div>
      <h1>Meus ingressos</h1>
      {error && <div className="alert-error">{error}</div>}
      {loading ? (
        <p>Carregando ingressos...</p>
      ) : tickets.length === 0 ? (
        <div className="card">
          <p>Você ainda não possui ingressos.</p>
        </div>
      ) : (
        <div className="grid">
          {tickets.map((ticket) => (
            <div key={ticket.ticketId} className="card">
              <h2>{ticket.event.name}</h2>
              <p>
                Status:{' '}
                <span className="badge">{translateTicketStatus(ticket.status)}</span>
              </p>
              <p>
                Código: <strong>{ticket.code}</strong>
              </p>
              <p>Data: {formatDateTimeBr(ticket.event.startsAt)}</p>
              <p>Local: {ticket.event.location}</p>
              <p>Valor: {formatBrl(ticket.priceCents)}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
