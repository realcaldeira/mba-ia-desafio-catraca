import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate('/');
  }

  return (
    <div>
      <header className="topbar">
        <nav>
          <Link to="/">Catraca</Link>
          <Link to="/">Vitrine</Link>
          {user && user.role === 'participant' && (
            <Link to="/my-tickets">Meus ingressos</Link>
          )}
          {user && user.role === 'organizer' && (
            <Link to="/organizer">Área do organizador</Link>
          )}
        </nav>
        <div className="topbar-right">
          {user ? (
            <>
              <span>{user.name}</span>
              <button type="button" className="btn btn-secondary" onClick={handleLogout}>
                Sair
              </button>
            </>
          ) : (
            <>
              <Link to="/login">Entrar</Link>
              <Link to="/register">Criar conta</Link>
            </>
          )}
        </div>
      </header>
      <main className="container">{children}</main>
    </div>
  );
}
