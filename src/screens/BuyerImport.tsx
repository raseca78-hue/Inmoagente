import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Screen } from '../components/Layout';
import { TextArea } from '../components/Fields';
import { leerPortapapeles } from '../lib/nativo';
import { parseLead } from '../lib/idealista';

export default function BuyerImport() {
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const paste = async () => {
    try {
      setText(await leerPortapapeles());
      setError(null);
    } catch {
      setError('No se ha podido leer el portapapeles. Pega el texto en el recuadro.');
    }
  };

  const go = () => {
    if (!text.trim()) {
      setError('Pega primero el texto del correo de la consulta.');
      return;
    }
    const l = parseLead(text);
    navigate('/compradores/nuevo', {
      state: { prefill: { nombre: l.nombre, telefono: l.telefono, email: l.email, anuncio: l.anuncio, operacion: l.operacion, notas: l.notas } },
    });
  };

  return (
    <Screen title="Importar consulta" back="/compradores">
      <div className="card">
        <p className="small">Copia el correo de una consulta (Idealista u otro portal) y pégalo aquí. La app saca nombre, teléfono, email y anuncio; tú lo revisas antes de guardar.</p>
        <button type="button" className="btn secondary block" onClick={paste}>Pegar del portapapeles</button>
        <TextArea label="Texto de la consulta" value={text} onChange={setText} rows={8} />
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      <button type="button" className="btn primary block" onClick={go}>Leer y crear comprador</button>
    </Screen>
  );
}
