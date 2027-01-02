import { useEffect } from 'react';
import { HashRouter, Route, Routes, useLocation } from 'react-router-dom';
import { BottomNav, NotFound } from './components/Layout';
import { Bloqueo } from './components/Bloqueo';
import { FirmasRecibidas } from './components/FirmasRecibidas';
import { ConHueco } from './components/Pro';
import { PuenteNativo } from './components/PuenteNativo';
import { UpdateBar } from './components/UpdateBar';
import Home from './screens/Home';
import Properties from './screens/Properties';
import PropertyForm from './screens/PropertyForm';
import PropertyDetail from './screens/PropertyDetail';
import EncargoFlow from './screens/EncargoFlow';
import Buyers from './screens/Buyers';
import BuyerForm from './screens/BuyerForm';
import BuyerImport from './screens/BuyerImport';
import BuyerDetail from './screens/BuyerDetail';
import Responder from './screens/Responder';
import VisitaFlow from './screens/VisitaFlow';
import DocumentView from './screens/DocumentView';
import Settings from './screens/Settings';
import RemoteSign from './screens/RemoteSign';
import ReceiveSign from './screens/ReceiveSign';
import Contratos, { NuevoContrato } from './screens/Contratos';
import ContratoEditor from './screens/ContratoEditor';
import ContratoDetail from './screens/ContratoDetail';
import ContratoFirmar from './screens/ContratoFirmar';
import FirmarContrato from './screens/FirmarContrato';
import Captar from './screens/Captar';
import RecibirPiso from './screens/RecibirPiso';
import ImportarPisos from './screens/ImportarPisos';
import Agenda from './screens/Agenda';
import CitaForm from './screens/CitaForm';
import CitaDetail from './screens/CitaDetail';
import SubirDocumento from './screens/SubirDocumento';
import SubidoDetail from './screens/SubidoDetail';
import ValoracionScreen from './screens/ValoracionScreen';
import MiWeb from './screens/MiWeb';
import { SincroWeb } from './components/EnMiWeb';
import Equipo, { SincroEquipo, UnirseEquipo } from './screens/Equipo';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <HashRouter>
      <ScrollToTop />
      <PuenteNativo />
      <SincroEquipo />
      <SincroWeb />
      <Bloqueo>
      <div className="app">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/pisos" element={<Properties />} />
          <Route path="/pisos/importar" element={<ImportarPisos />} />
          <Route path="/pisos/nuevo" element={<ConHueco tipo="piso" titulo="Captar piso" back="/pisos"><PropertyForm /></ConHueco>} />
          <Route path="/pisos/:id" element={<PropertyDetail />} />
          <Route path="/pisos/:id/editar" element={<PropertyForm />} />
          <Route path="/pisos/:id/encargo" element={<ConHueco tipo="firma" titulo="Nota de encargo" back="/pisos"><EncargoFlow /></ConHueco>} />
          <Route path="/pisos/:id/valoracion" element={<ValoracionScreen />} />
          <Route path="/agenda" element={<Agenda />} />
          <Route path="/agenda/nueva" element={<CitaForm />} />
          <Route path="/agenda/:id" element={<CitaDetail />} />
          <Route path="/agenda/:id/editar" element={<CitaForm />} />
          <Route path="/compradores" element={<Buyers />} />
          <Route path="/compradores/importar" element={<BuyerImport />} />
          <Route path="/compradores/nuevo" element={<BuyerForm />} />
          <Route path="/compradores/:id" element={<BuyerDetail />} />
          <Route path="/compradores/:id/responder" element={<Responder />} />
          <Route path="/compradores/:id/editar" element={<BuyerForm />} />
          <Route path="/visitas/nueva" element={<ConHueco tipo="firma" titulo="Hoja de visita" back="/"><VisitaFlow /></ConHueco>} />
          <Route path="/documentos/:id" element={<DocumentView />} />
          <Route path="/subir" element={<SubirDocumento />} />
          <Route path="/subidos/:id" element={<SubidoDetail />} />
          <Route path="/ajustes" element={<Settings />} />
          <Route path="/web" element={<MiWeb />} />
          <Route path="/equipo" element={<Equipo />} />
          <Route path="/equipo/unirse" element={<UnirseEquipo />} />
          <Route path="/firmar" element={<RemoteSign />} />
          <Route path="/recibir" element={<ReceiveSign />} />
          <Route path="/contratos" element={<Contratos />} />
          <Route path="/contratos/nuevo" element={<NuevoContrato />} />
          <Route path="/contratos/:id" element={<ContratoDetail />} />
          <Route path="/contratos/:id/editar" element={<ContratoEditor />} />
          <Route path="/contratos/:id/firmar/:parteId" element={<ContratoFirmar />} />
          <Route path="/firmar-contrato" element={<FirmarContrato />} />
          <Route path="/captar" element={<Captar />} />
          <Route path="/recibir-piso" element={<RecibirPiso />} />
          <Route path="*" element={<NotFound what="Esta página" back="/" />} />
        </Routes>
        <BottomNav />
      </div>
      <FirmasRecibidas />
      </Bloqueo>
      <UpdateBar />
    </HashRouter>
  );
}
