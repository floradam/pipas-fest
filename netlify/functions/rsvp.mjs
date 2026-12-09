// =========================================================
// PIPAS FEST — salvataggio RSVP su Notion (Netlify Function)
//
// Il form del sito manda qui la risposta (POST /api/rsvp). Il database
// Notion "Invitati" contiene già una riga per ogni invitato: la funzione
// cerca la riga con lo stesso Nome e la aggiorna. Se il nome non c'è,
// crea una riga nuova, così nessuna risposta va persa.
// La chiave di Notion resta sul server: nel browser non compare mai.
//
// Variabili d'ambiente da impostare su Netlify:
//   NOTION_TOKEN        chiave dell'integrazione Notion (ntn_… / secret_…)
//   NOTION_DATABASE_ID  facoltativo: id del database (default b23285eb0acc82eb8ecf81f2b024eccb)
//
// Colonne del database Notion. La funzione le legge da Notion a ogni risposta
// e le riconosce dal tipo e dal nome (maiuscole e accenti non contano), quindi
// rinominarle un po' non rompe nulla:
//   Nome                    Titolo                (l'unica colonna titolo)
//   Partecipa               Selezione  (opzioni: Sì, No, In attesa)
//   Email                   Email                 (l'unica colonna email)
//   Restrizioni alimentari  Testo                 (nome con "aliment" o "restriz")
//   Necessità               Testo                 (nome con "necess")
//   Risposto il             Data                  (nome con "rispost", o l'unica data)
//   Navetta                 Casella di controllo  (nome con "navett"; spuntata solo se "Sì")
//   Open Mic                Casella di controllo  (nome con "open" o "mic"; spuntata solo se "Sì")
// La colonna Gruppo non viene toccata.
// =========================================================

const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

function findColumns(props) {
  const cols = Object.entries(props).map(([key, v]) => ({ key, type: v.type, n: norm(key), v }));
  const pick = (type, test = () => true) => cols.find((c) => c.type === type && test(c))?.key;
  return {
    name: pick('title'),
    attending: pick('select', (c) => c.n.includes('partecip'))
      || pick('select', (c) => c.v.select.options.some((o) => o.name === 'Sì')),
    email: pick('email'),
    diet: pick('rich_text', (c) => c.n.includes('aliment') || c.n.includes('restriz')),
    needs: pick('rich_text', (c) => c.n.includes('necess')),
    at: pick('date', (c) => c.n.includes('rispost')) || pick('date'),
    shuttle: pick('checkbox', (c) => c.n.includes('navett')),
    openMic: pick('checkbox', (c) => c.n.includes('open') || c.n.includes('mic')),
  };
}

const clip = (v, n = 500) => String(v ?? '').trim().slice(0, n);
const text = (v) => (v ? [{ type: 'text', text: { content: v } }] : []);
const plain = (rich) => (rich || []).map((t) => t.plain_text).join('').trim();

export default async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  // l'id del database non è un segreto (senza la chiave non serve a nulla): di default è quello del Pipas Fest
  const { NOTION_TOKEN, NOTION_DATABASE_ID = 'b23285eb0acc82eb8ecf81f2b024eccb' } = process.env;
  if (!NOTION_TOKEN) {
    return Response.json({ ok: false, error: 'Notion non configurato' }, { status: 500 });
  }

  let body;
  try { body = await req.json(); } catch { return Response.json({ ok: false }, { status: 400 }); }

  const name = clip(body.name, 120);
  const attending = body.attending === 'si' ? 'Sì' : body.attending === 'no' ? 'No' : null;
  if (!name || !attending) return Response.json({ ok: false, error: 'Dati mancanti' }, { status: 400 });
  const email = clip(body.email, 200);
  if (attending === 'Sì' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return Response.json({ ok: false, error: 'Email non valida' }, { status: 400 });
  }

  const notion = (path, method, payload) => fetch(`https://api.notion.com/v1/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${NOTION_TOKEN}`,
      'Notion-Version': '2022-06-28',
      'Content-Type': 'application/json',
    },
    body: payload ? JSON.stringify(payload) : undefined,
  });

  // 0. legge le colonne attuali del database
  const meta = await notion(`databases/${NOTION_DATABASE_ID}`, 'GET');
  if (!meta.ok) {
    console.error('Notion database error', meta.status, await meta.text());
    return Response.json({ ok: false }, { status: 502 });
  }
  const COL = findColumns((await meta.json()).properties || {});
  if (!COL.name || !COL.attending) {
    console.error('Notion: mancano le colonne Nome o Partecipa', COL);
    return Response.json({ ok: false }, { status: 502 });
  }
  const missing = ['email', 'diet', 'needs', 'at', 'shuttle', 'openMic'].filter((k) => !COL[k]);
  if (missing.length) console.warn('Notion: colonne non trovate, salto', missing);

  const properties = { [COL.attending]: { select: { name: attending } } };
  if (COL.email) properties[COL.email] = { email: email || null };
  if (COL.diet) properties[COL.diet] = { rich_text: text(clip(body.diet)) };
  if (COL.needs) properties[COL.needs] = { rich_text: text(clip(body.needs)) };
  if (COL.at) properties[COL.at] = { date: { start: new Date().toISOString() } };
  // chi non viene, o non risponde, resta con la casella vuota
  if (COL.shuttle) properties[COL.shuttle] = { checkbox: attending === 'Sì' && body.shuttle === true };
  if (COL.openMic) properties[COL.openMic] = { checkbox: attending === 'Sì' && body.openMic === true };

  // 1. cerca l'invitato (confronto sul nome senza spazi in eccesso, maiuscole incluse)
  let pageId = null;
  const q = await notion(`databases/${NOTION_DATABASE_ID}/query`, 'POST', {
    filter: { property: COL.name, title: { contains: name } },
    page_size: 20,
  });
  if (q.ok) {
    const { results = [] } = await q.json();
    const hit = results.find((p) => plain(p.properties?.[COL.name]?.title) === name);
    if (hit) pageId = hit.id;
  } else {
    console.error('Notion query error', q.status, await q.text());
  }

  // 2. aggiorna la sua riga, oppure ne crea una nuova
  const res = pageId
    ? await notion(`pages/${pageId}`, 'PATCH', { properties })
    : await notion('pages', 'POST', {
        parent: { database_id: NOTION_DATABASE_ID },
        properties: { [COL.name]: { title: text(name) }, ...properties },
      });

  if (!res.ok) {
    console.error('Notion error', res.status, await res.text());
    return Response.json({ ok: false }, { status: 502 });
  }
  return Response.json({ ok: true, updated: !!pageId });
};

export const config = { path: '/api/rsvp' };
