import { createClient } from '@supabase/supabase-js';

const supabaseAdmin = createClient(
  process.env.VITE_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-api-key');

  if (req.method === 'OPTIONS') return res.status(200).end();

  const apiKey = req.headers['x-api-key'];
  if (!apiKey) {
    return res.status(401).json({ error: 'Falta el header x-api-key' });
  }

  const { data: keyData, error: keyError } = await supabaseAdmin
    .from('user_api_keys')
    .select('user_id')
    .eq('api_key', apiKey)
    .single();

  if (keyError || !keyData) {
    return res.status(403).json({ error: 'API Key inválida o revocada' });
  }

  const userId = keyData.user_id;

  try {
    if (req.method === 'GET') {
      const { data, error } = await supabaseAdmin
        .from('saved_links')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      return res.status(200).json({ links: data || [] });
    }

    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      let { url, title = '', description = '' } = body;

      if (!url || !String(url).trim()) {
        return res.status(400).json({ error: 'El campo url es obligatorio' });
      }

      url = String(url).trim();
      if (!url.startsWith('http://') && !url.startsWith('https://')) {
        url = `https://${url}`;
      }

      let fallbackTitle = url;
      try {
        fallbackTitle = new URL(url).hostname.replace(/^www\./, '');
      } catch {
        // Keep raw URL if URL constructor fails
      }

      const finalTitle = String(title || '').trim() || fallbackTitle;

      const { data, error } = await supabaseAdmin
        .from('saved_links')
        .insert({
          user_id: userId,
          url,
          title: finalTitle,
          description: String(description || '').trim(),
          read: false
        })
        .select()
        .single();

      if (error) throw error;
      return res.status(201).json({
        message: 'Enlace guardado en Ver más tarde',
        link: data
      });
    }

    return res.status(405).json({ error: 'Método no permitido' });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
