import { formatBrl } from '../lib/api';

export interface EventDashboardData {
  confirmed: number;
  pending: number;
  checkIns: number;
  availableSeats: number;
  revenueCents: number;
  refunded: number;
}

interface EventDashboardPanelProps {
  dashboard: EventDashboardData | null;
  error: string | null;
}

const statStyle = {
  padding: '12px',
  border: '1px solid #e4e4e7',
  borderRadius: '6px'
};

export function EventDashboardPanel({ dashboard, error }: EventDashboardPanelProps) {
  const stats: Array<[string, string]> = dashboard
    ? [
        ['Confirmados', String(dashboard.confirmed)],
        ['Pendentes', String(dashboard.pending)],
        ['Check-ins', String(dashboard.checkIns)],
        ['Vagas disponíveis', String(dashboard.availableSeats)],
        ['Receita', formatBrl(dashboard.revenueCents)],
        ['Estornados', String(dashboard.refunded)]
      ]
    : [];

  return (
    <div className="card">
      <h2>Painel do evento</h2>
      {error && <div className="alert-error">{error}</div>}
      {!error && !dashboard && <p>Carregando painel...</p>}
      {dashboard && (
        <div className="grid">
          {stats.map(([label, value]) => (
            <div key={label} style={statStyle} data-testid={`dashboard-${label}`}>
              <strong>{label}:</strong> <span>{value}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
