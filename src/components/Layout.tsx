import type { ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { IconBack, IconBuilding, IconHome, IconPen, IconSettings, IconUsers } from './icons';

export function Screen({ title, back, action, children }: { title: string; back?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <>
      <header className="topbar">
        {back && (
          <Link to={back} className="icon-btn" aria-label="Volver">
            <IconBack />
          </Link>
        )}
        <h1>{title}</h1>
        {action}
      </header>
      <main className="main">{children}</main>
    </>
  );
}

export function BottomNav() {
  const { pathname } = useLocation();
  // El propietario que firma a distancia no debe ver la app del agente.
  if (pathname.startsWith('/firmar') || pathname.startsWith('/captar')) return null;
  const cls = ({ isActive }: { isActive: boolean }) => (isActive ? 'active' : '');
  return (
    <nav className="nav" aria-label="Menú principal">
      <NavLink to="/" end className={cls}><IconHome />Inicio</NavLink>
      <NavLink to="/pisos" className={cls}><IconBuilding />Pisos</NavLink>
      <NavLink to="/compradores" className={cls}><IconUsers />Clientes</NavLink>
      <NavLink to="/contratos" className={cls}><IconPen size={22} />Contratos</NavLink>
      <NavLink to="/ajustes" className={cls}><IconSettings />Ajustes</NavLink>
    </nav>
  );
}

export function Loading() {
  return <p className="muted" role="status">Cargando…</p>;
}

export function NotFound({ what, back }: { what: string; back: string }) {
  return (
    <Screen title="No encontrado" back={back}>
      <div className="empty">
        <p>{what} no existe o se ha borrado.</p>
        <Link to={back} className="btn secondary">Volver</Link>
      </div>
    </Screen>
  );
}
