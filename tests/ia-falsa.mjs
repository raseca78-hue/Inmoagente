import { createServer } from 'node:http';
let ultimo = '';
createServer((req, res) => {
  if (req.method !== 'POST') return res.end(ultimo);
  let b = '';
  req.on('data', (d) => (b += d));
  req.on('end', () => {
    ultimo = b;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: 'Hola {nombre}, soy {agente}. Gracias por tu interés en el piso. Sobre las cargas, lo consulto y te lo confirmo. ¿Qué días te vendría bien verlo?' } }] }));
  });
}).listen(4175);
