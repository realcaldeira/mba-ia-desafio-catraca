import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { ApiError, apiRequest, formatBrl, formatDateTimeBr } from '../lib/api';
import { PublicEvent } from './ShowcasePage';

interface PurchaseResponse {
  ticketId: string;
  code: string;
  status: 'pending';
}

export function EventDetailPage() {
  const { eventId } = useParams();
  const { user } = useAuth();
  const [event, setEvent] = useState<PublicEvent | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [cardNumber, setCardNumber] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [purchaseSuccess, setPurchaseSuccess] = useState<PurchaseResponse | null>(null);

  const loadEvent = useCallback(async () => {
    if (!eventId) return;
    try {
      const res = await apiRequest<{ event: PublicEvent }>(`/api/events/${eventId}`);
      setEvent(res.event);
      setNotFound(false);
    } catch {
      setNotFound(true);
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    void loadEvent();
  }, [loadEvent]);

  async function handlePurchase(e: React.FormEvent) {
    e.preventDefault();
    if (!event) return;

    setError(null);
    setPurchaseSuccess(null);

    const normalizedCard = cardNumber.trim();
    if (!/^\d{16}$/.test(normalizedCard)) {
      setError('Informe um número de cartão válido com exatamente 16 dígitos.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await apiRequest<PurchaseResponse>(
        `/api/events/${event.id}/purchases`,
        {
          method: 'POST',
          body: JSON.stringify({ cardNumber: normalizedCard })
        }
      );
      setPurchaseSuccess(result);
      setCardNumber('');
      await loadEvent();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'sold_out') {
        setError('Ingressos esgotados');
        setEvent((prev) => (prev ? { ...prev, availableSeats: 0 } : prev));
      } else if (err instanceof ApiError && err.code === 'event_not_available') {
        setError('Este evento não está mais disponível para compra.');
      } else if (err instanceof ApiError && err.code === 'invalid_request') {
        setError('Informe um número de cartão válido com exatamente 16 dígitos.');
      } else {
        setError('Não foi possível concluir a compra.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <p>Carregando...</p>;
  if (notFound || !event) {
    return (
      <div className="card">
        <h1>Evento indisponível</h1>
        <p>Este evento não foi encontrado ou não está publicado.</p>
      </div>
    );
  }

  const isSoldOut = event.availableSeats <= 0;

  return (
    <div className="card">
      <h1>{event.name}</h1>
      <p>Data: {formatDateTimeBr(event.startsAt)}</p>
      <p>Local: {event.location}</p>
      <p>Preço: {formatBrl(event.priceCents)}</p>
      <p>
        {isSoldOut
          ? 'Ingressos esgotados'
          : `Vagas disponíveis: ${event.availableSeats}`}
      </p>

      {purchaseSuccess && (
        <div className="alert-success">
          <p>
            Pedido recebido! Código do ingresso:{' '}
            <strong>{purchaseSuccess.code}</strong> (status: pendente).
          </p>
          <p>
            Acompanhe a confirmação em{' '}
            <Link to="/my-tickets">Meus ingressos</Link>.
          </p>
        </div>
      )}

      {error && <div className="alert-error">{error}</div>}

      {!isSoldOut && user?.role === 'participant' && (
        <form onSubmit={handlePurchase}>
          <h2>Comprar ingresso (1 unidade)</h2>
          <div className="field">
            <label htmlFor="card-number">Número do cartão (16 dígitos)</label>
            <input
              id="card-number"
              type="text"
              inputMode="numeric"
              maxLength={16}
              placeholder="4000000000000001"
              value={cardNumber}
              onChange={(e) => setCardNumber(e.target.value)}
              required
            />
          </div>
          <button type="submit" className="btn" disabled={submitting}>
            {submitting ? 'Enviando...' : 'Comprar ingresso'}
          </button>
        </form>
      )}

      {!isSoldOut && !user && (
        <p>
          <Link to="/login">Entrar</Link> ou <Link to="/register">Criar conta</Link>{' '}
          para comprar um ingresso.
        </p>
      )}

      {!isSoldOut && user && user.role !== 'participant' && (
        <p>Para comprar ingressos na vitrine, acesse com uma conta de participante.</p>
      )}
    </div>
  );
}
