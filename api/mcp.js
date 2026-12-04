import { createClient } from '@supabase/supabase-js';

const supabaseAdmin = createClient(
  process.env.VITE_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const VALID_STATUSES = [
  'Inbox', 'Next Action', 'Action', 'In Progress', 'Someday', 'Waiting', 'Completado'
];

const SUPPORTED_PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];

const TOOLS = [
  {
    name: 'listar_tareas_gtd',
    description:
      'Obtiene la lista de tareas del sistema GTD del usuario, además de los contextos y proyectos disponibles.',
    inputSchema: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: VALID_STATUSES,
          description: 'Filtrar por estado GTD específico'
        },
        context_id: {
          type: 'string',
          description: 'Filtrar por UUID de contexto'
        },
        project_id: {
          type: 'string',
          description: 'Filtrar por UUID de proyecto'
        }
      },
      additionalProperties: false
    }
  },
  {
    name: 'crear_tarea_gtd',
    description:
      "Crea una nueva tarea en el flujo GTD. Si no se indica contexto, usa 'Trabajo' por defecto o crea uno nuevo si se pasa context_name.",
    inputSchema: {
      type: 'object',
      properties: {
        title: {
          type: 'string',
          minLength: 1,
          description: 'Título claro y accionable de la tarea'
        },
        description: {
          type: 'string',
          description: 'Descripción, detalles o siguientes pasos (soporta Markdown GFM)'
        },
        status: {
          type: 'string',
          enum: VALID_STATUSES,
          default: 'Inbox',
          description: 'Estado inicial de la tarea'
        },
        context_name: {
          type: 'string',
          description: "Nombre del contexto (ej. 'Trabajo', 'Casa'). Se crea si no existe."
        },
        context_id: {
          type: 'string',
          description: 'UUID del contexto si ya se conoce'
        },
        project_id: {
          type: ['string', 'null'],
          description: 'UUID del proyecto asociado (opcional)'
        }
      },
      required: ['title'],
      additionalProperties: false
    }
  },
  {
    name: 'actualizar_tarea_gtd',
    description:
      'Modifica el título, descripción, contexto, proyecto o cambia libremente el estado de una tarea existente.',
    inputSchema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          description: 'UUID de la tarea a modificar'
        },
        title: {
          type: 'string',
          description: 'Nuevo título'
        },
        description: {
          type: 'string',
          description: 'Nueva descripción'
        },
        status: {
          type: 'string',
          enum: VALID_STATUSES,
          description: 'Nuevo estado (transición libre permitida)'
        },
        context_id: {
          type: 'string',
          description: 'Nuevo UUID de contexto'
        },
        project_id: {
          type: ['string', 'null'],
          description: 'Nuevo UUID de proyecto (o null para desasignar)'
        }
      },
      required: ['id'],
      additionalProperties: false
    }
  }
];

function extractApiKey(req) {
  if (req.query?.key) return String(req.query.key).trim();
  if (req.headers['x-api-key']) return String(req.headers['x-api-key']).trim();
  const auth = req.headers['authorization'];
  if (typeof auth === 'string' && auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  return null;
}

async function executeTool(name, args = {}, userId) {
  if (name === 'listar_tareas_gtd') {
    const { status, context_id, project_id } = args;

    let query = supabaseAdmin
      .from('tasks')
      .select('*, contexts(name), projects(name)')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (status) query = query.eq('status', status);
    if (context_id) query = query.eq('context_id', context_id);
    if (project_id) query = query.eq('project_id', project_id);

    const [tasksRes, contextsRes, projectsRes] = await Promise.all([
      query,
      supabaseAdmin.from('contexts').select('id, name').eq('user_id', userId),
      supabaseAdmin.from('projects').select('id, name, active').eq('user_id', userId)
    ]);

    if (tasksRes.error) throw tasksRes.error;

    return {
      tasks: tasksRes.data || [],
      available_contexts: contextsRes.data || [],
      available_projects: projectsRes.data || [],
      valid_statuses: VALID_STATUSES
    };
  }

  if (name === 'crear_tarea_gtd') {
    const { title, description = '', status = 'Inbox', context_id, context_name, project_id = null } = args;

    if (!title || !String(title).trim()) {
      throw new Error('El campo title es obligatorio');
    }
    if (!VALID_STATUSES.includes(status)) {
      throw new Error(`Estado inválido. Permitidos: ${VALID_STATUSES.join(', ')}`);
    }

    let resolvedContextId = context_id;
    if (!resolvedContextId) {
      const targetName = context_name || 'Trabajo';
      const { data: ctx } = await supabaseAdmin
        .from('contexts')
        .select('id')
        .eq('user_id', userId)
        .ilike('name', targetName)
        .single();

      if (ctx) {
        resolvedContextId = ctx.id;
      } else {
        const { data: newCtx, error: ctxErr } = await supabaseAdmin
          .from('contexts')
          .insert({ user_id: userId, name: targetName })
          .select('id')
          .single();
        if (ctxErr) throw ctxErr;
        resolvedContextId = newCtx.id;
      }
    }

    const { data, error } = await supabaseAdmin
      .from('tasks')
      .insert({
        user_id: userId,
        title: String(title).trim(),
        description,
        status,
        context_id: resolvedContextId,
        project_id
      })
      .select('*, contexts(name), projects(name)')
      .single();

    if (error) throw error;
    return { message: 'Tarea creada', task: data };
  }

  if (name === 'actualizar_tarea_gtd') {
    const { id, title, description, status, context_id, project_id } = args;
    if (!id) throw new Error('El campo id de la tarea es obligatorio');

    const updates = {};
    if (title !== undefined) updates.title = title;
    if (description !== undefined) updates.description = description;
    if (status !== undefined) {
      if (!VALID_STATUSES.includes(status)) {
        throw new Error(`Estado inválido. Permitidos: ${VALID_STATUSES.join(', ')}`);
      }
      updates.status = status;
    }
    if (context_id !== undefined) updates.context_id = context_id;
    if (project_id !== undefined) updates.project_id = project_id;

    const { data, error } = await supabaseAdmin
      .from('tasks')
      .update(updates)
      .eq('id', id)
      .eq('user_id', userId)
      .select('*, contexts(name), projects(name)')
      .single();

    if (error) throw error;
    return { message: 'Tarea actualizada', task: data };
  }

  throw new Error(`Herramienta desconocida: ${name}`);
}

async function handleJsonRpcMessage(msg, userId) {
  if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || !msg.method) {
    return {
      jsonrpc: '2.0',
      id: msg?.id ?? null,
      error: { code: -32600, message: 'Invalid Request' }
    };
  }

  const isNotification = msg.id === undefined || msg.id === null;

  if (msg.method === 'notifications/initialized' || msg.method.startsWith('notifications/')) {
    return null;
  }

  if (isNotification) {
    return null;
  }

  try {
    switch (msg.method) {
      case 'initialize': {
        const requestedVersion = msg.params?.protocolVersion;
        const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(requestedVersion)
          ? requestedVersion
          : '2025-03-26';

        return {
          jsonrpc: '2.0',
          id: msg.id,
          result: {
            protocolVersion,
            capabilities: {
              tools: { listChanged: false }
            },
            serverInfo: {
              name: 'gtd-supabase-connector',
              version: '1.0.0'
            }
          }
        };
      }

      case 'ping':
        return { jsonrpc: '2.0', id: msg.id, result: {} };

      case 'tools/list':
        return {
          jsonrpc: '2.0',
          id: msg.id,
          result: { tools: TOOLS }
        };

      case 'tools/call': {
        const toolName = msg.params?.name;
        const toolArgs = msg.params?.arguments || {};
        try {
          const data = await executeTool(toolName, toolArgs, userId);
          return {
            jsonrpc: '2.0',
            id: msg.id,
            result: {
              content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
              isError: false
            }
          };
        } catch (toolErr) {
          return {
            jsonrpc: '2.0',
            id: msg.id,
            result: {
              content: [{ type: 'text', text: `Error: ${toolErr.message}` }],
              isError: true
            }
          };
        }
      }

      default:
        return {
          jsonrpc: '2.0',
          id: msg.id,
          error: { code: -32601, message: `Method not found: ${msg.method}` }
        };
    }
  } catch (err) {
    return {
      jsonrpc: '2.0',
      id: msg.id,
      error: { code: -32603, message: err.message }
    };
  }
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version, x-api-key, Authorization'
  );

  if (req.method === 'OPTIONS') return res.status(200).end();

  if (req.method === 'GET' || req.method === 'DELETE') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(405).json({ error: 'Method Not Allowed (stateless StreamableHTTP server)' });
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(405).json({ error: 'Solo se permite POST' });
  }

  const apiKey = extractApiKey(req);
  if (!apiKey) {
    return res.status(401).json({ error: 'Falta la clave API (?key=... o header x-api-key)' });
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

  let payload = req.body;
  if (typeof payload === 'string') {
    try {
      payload = JSON.parse(payload);
    } catch {
      return res.status(400).json({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error' }
      });
    }
  }

  if (Array.isArray(payload)) {
    const responses = (
      await Promise.all(payload.map((msg) => handleJsonRpcMessage(msg, userId)))
    ).filter(Boolean);

    if (responses.length === 0) {
      return res.status(202).end();
    }
    return res.status(200).json(responses);
  }

  const response = await handleJsonRpcMessage(payload, userId);
  if (!response) {
    return res.status(202).end();
  }
  return res.status(200).json(response);
}
