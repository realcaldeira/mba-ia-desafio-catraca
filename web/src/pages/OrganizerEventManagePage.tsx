import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { EventCheckinForm } from '../components/EventCheckinForm';
import { EventDashboardData, EventDashboardPanel } from '../components/EventDashboardPanel';
import {
  ApiError,
  apiRequest,
  formatBrl,
  formatCentsForInput,
  formatDateTimeBr,
  parseBrlInputToCents,
  toDatetimeLocalValue,
  translateEventStatus
} from '../lib/api';
import { OrganizerEvent } from './OrganizerEventsPage';

export function OrganizerEventManagePage() {
  const { eventId } = useParams();
  const [event, setEvent] = useState<OrganizerEvent | null>(null);
  const [loading, setLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);
  const [dashboard, setDashboard] = useState<EventDashboardData | null>(null);
  const [dashboardError, setDashboardError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [location, setLocation] = useState('');
  const [capacity, setCapacity] = useState('');
  const [price, setPrice] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  function syncForm(ev: OrganizerEvent) {
    setName(ev.name);
    setStartsAt(toDatetimeLocalValue(ev.startsAt));
    setLocation(ev.location);
    setCapacity(String(ev.capacity));
    setPrice(formatCentsForInput(ev.priceCents));
  }

  async function loadDashboard() {
    if (!eventId) return;
    try {
      const data = await apiRequest<EventDashboardData>(
        `/api/organizer/events/${eventId}/dashboard`
      );
      setDashboard(data);
      setDashboardError(null);
    } catch {
      setDashboardError('Não foi possível carregar o painel do evento.');
    }
  }

  async function loadEvent() {
    if (!eventId) return;
    try {
      const res = await apiRequest<{ event: OrganizerEvent }>(
        `/api/organizer/events/${eventId}`
      );
      setEvent(res.event);
      syncForm(res.event);
      setAccessDenied(false);
      await loadDashboard();
    } catch {
      setEvent(null);
      setAccessDenied(true);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setConfirmingCancel(false);
    setCancelError(null);
    void loadEvent();
  }, [eventId]);

  if (loading) return <p>Carregando...</p>;

  if (accessDenied || !event) {
    return (
      <div className="card">
        <h1>Evento indisponível</h1>
        <p>Você não tem permissão para visualizar ou gerenciar este evento.</p>
      </div>
    );
  }

  async function handlePublish() {
    if (!eventId) return;
    setError(null);
    setSuccess(null);
    try {
      const res = await apiRequest<{ event: OrganizerEvent }>(
        `/api/organizer/events/${eventId}/publish`,
        { method: 'POST' }
      );
      setEvent(res.event);
      setSuccess('Evento publicado na vitrine.');
      await loadDashboard();
    } catch {
      setError('Não foi possível publicar o evento.');
    }
  }

  async function handleCancelEvent() {
    if (!eventId) return;
    setCancelling(true);
    setCancelError(null);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiRequest<{ event: OrganizerEvent }>(
        `/api/organizer/events/${eventId}/cancel`,
        { method: 'POST' }
      );
      setEvent(res.event);
      setConfirmingCancel(false);
      await loadDashboard();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'event_cannot_be_cancelled') {
        setCancelError('Só é possível cancelar um evento publicado.');
        await loadEvent();
      } else {
        setCancelError('Não foi possível cancelar o evento.');
      }
    } finally {
      setCancelling(false);
    }
  }

  async function handleUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!eventId) return;
    setError(null);
    setSuccess(null);

    const parsedDate = new Date(startsAt);
    if (Number.isNaN(parsedDate.getTime())) {
      setError('Data e hora inválidas.');
      return;
    }

    try {
      const res = await apiRequest<{ event: OrganizerEvent }>(
        `/api/organizer/events/${eventId}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            name,
            startsAt: parsedDate.toISOString(),
            location,
            capacity: Number(capacity),
            priceCents: parseBrlInputToCents(price)
          })
        }
      );
      setEvent(res.event);
      syncForm(res.event);
      setSuccess('Alterações salvas.');
      await loadDashboard();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'capacity_below_occupied') {
        setError('A lotação não pode ficar menor que as vagas já ocupadas.');
      } else if (err instanceof ApiError && err.code === 'starts_at_must_be_future') {
        setError('A data de início deve estar no futuro.');
      } else if (err instanceof ApiError && err.code === 'event_cancelled') {
        setError('Evento cancelado não pode ser editado.');
      } else {
        setError('Não foi possível salvar as alterações.');
      }
    }
  }

  return (
    <div>
      <div className="card">
        <h1>{event.name}</h1>
        <p>
          Status: <span className="badge">{translateEventStatus(event.status)}</span>
        </p>
        <p>ID do evento: {event.id}</p>
        <p>Data: {formatDateTimeBr(event.startsAt)}</p>
        <p>Local: {event.location}</p>
        <p>Lotação: {event.capacity}</p>
        <p>Preço vigente: {formatBrl(event.priceCents)}</p>
        {event.status === 'draft' && (
          <button type="button" className="btn" onClick={handlePublish}>
            Publicar evento
          </button>
        )}
        {event.status === 'published' && (
          <div className="cancel-area">
            {cancelError && <div className="alert-error">{cancelError}</div>}
            {!confirmingCancel ? (
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  setCancelError(null);
                  setConfirmingCancel(true);
                }}
              >
                Cancelar evento
              </button>
            ) : (
              <div className="alert-error" role="alertdialog" aria-labelledby="cancel-confirm-text">
                <p id="cancel-confirm-text" className="cancel-confirm-text">
                  Tem certeza que deseja cancelar este evento? Esta ação é irreversível:
                  confirmados serão estornados, pendentes serão cancelados e o evento sairá da
                  vitrine e da API de parceiros.
                </p>
                <div className="cancel-actions">
                  <button
                    type="button"
                    className="btn btn-danger"
                    disabled={cancelling}
                    onClick={handleCancelEvent}
                  >
                    {cancelling ? 'Cancelando...' : 'Confirmar cancelamento'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={cancelling}
                    onClick={() => setConfirmingCancel(false)}
                  >
                    Voltar
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
        {event.status === 'cancelled' && (
          <div className="alert-error cancel-area" role="status">
            Evento cancelado. Esta ação é irreversível: o evento não pode ser editado nem
            republicado.
          </div>
        )}
      </div>

      <EventDashboardPanel dashboard={dashboard} error={dashboardError} />

      <EventCheckinForm eventId={event.id} onCheckedIn={loadDashboard} />

      {event.status !== 'cancelled' && (
        <div className="card">
          <h2>Editar evento</h2>
          {error && <div className="alert-error">{error}</div>}
          {success && <div className="alert-success">{success}</div>}
          <form onSubmit={handleUpdate}>
            <div className="field">
              <label htmlFor="edit-name">Nome do evento</label>
              <input
                id="edit-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="edit-starts-at">Data e hora de início</label>
              <input
                id="edit-starts-at"
                type="datetime-local"
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="edit-location">Local</label>
              <input
                id="edit-location"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="edit-capacity">Lotação</label>
              <input
                id="edit-capacity"
                type="number"
                min={1}
                step={1}
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="edit-price">Preço (R$)</label>
              <input
                id="edit-price"
                type="text"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                required
              />
            </div>
            <button type="submit" className="btn">
              Salvar alterações
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
