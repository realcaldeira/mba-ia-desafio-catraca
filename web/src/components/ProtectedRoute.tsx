import React from 'react';
import { useAuth } from '../contexts/AuthContext';

interface ProtectedRouteProps {
  allowedRole: 'organizer' | 'participant';
  children: React.ReactNode;
}

export function ProtectedRoute({ allowedRole, children }: ProtectedRouteProps) {
  const { user, loading } = useAuth();

  if (loading) {
    return <p>Carregando...</p>;
  }

  if (!user || user.role !== allowedRole) {
    return (
      <div className="card">
        <h1>Acesso restrito</h1>
        <p>Você não tem permissão para acessar esta área.</p>
      </div>
    );
  }

  return <>{children}</>;
}
