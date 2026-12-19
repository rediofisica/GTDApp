import React, { useState, useRef } from 'react';
import { supabase } from '../lib/supabase';
import {
  X, Download, Upload, Database, CheckCircle2, AlertTriangle, Loader2, FileJson
} from 'lucide-react';

export default function BackupModal({
  isOpen,
  onClose,
  session,
  tasks = [],
  contexts = [],
  projects = [],
  links = [],
  linksTableMissing = false,
  checklists = [],
  checklistsTableMissing = false,
  onRestoreSuccess
}) {
  const fileInputRef = useRef(null);
  const [selectedFileName, setSelectedFileName] = useState('');
  const [parsedBackup, setParsedBackup] = useState(null);
  const [restoreMode, setRestoreMode] = useState('merge'); // 'merge' | 'replace'
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [feedback, setFeedback] = useState(null); // { type: 'success' | 'error', text: string }

  if (!isOpen) return null;

  const handleExport = () => {
    const now = new Date();
    const dateStr = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0')
    ].join('-');

    const payload = {
      app: 'GTD Workspace',
      version: 1,
      exported_at: now.toISOString(),
      user_email: session?.user?.email || null,
      data: {
        contexts,
        projects,
        tasks,
        saved_links: links,
        checklists
      }
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gtd-backup-${dateStr}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    setFeedback({
      type: 'success',
      text: `Copia descargada: gtd-backup-${dateStr}.json`
    });
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    setFeedback(null);
    setConfirmReplace(false);
    if (!file) {
      setSelectedFileName('');
      setParsedBackup(null);
      return;
    }

    try {
      const text = await file.text();
      const json = JSON.parse(text);
      const data = json?.data || json;

      if (
        !data ||
        !Array.isArray(data.contexts) ||
        !Array.isArray(data.projects) ||
        !Array.isArray(data.tasks)
      ) {
        throw new Error('El archivo no tiene el formato de copia de seguridad de GTD Workspace.');
      }

      setSelectedFileName(file.name);
      setParsedBackup({
        exported_at: json.exported_at || null,
        contexts: data.contexts,
        projects: data.projects,
        tasks: data.tasks,
        saved_links: Array.isArray(data.saved_links) ? data.saved_links : [],
        checklists: Array.isArray(data.checklists) ? data.checklists : []
      });
    } catch (err) {
      setSelectedFileName('');
      setParsedBackup(null);
      setFeedback({
        type: 'error',
        text: err.message || 'No se pudo leer el archivo JSON.'
      });
    }
  };

  const handleRestore = async () => {
    if (!parsedBackup || !session?.user?.id) return;
    if (restoreMode === 'replace' && !confirmReplace) {
      setConfirmReplace(true);
      return;
    }

    setRestoring(true);
    setFeedback(null);
    const userId = session.user.id;

    try {
      // 1. If replace mode: delete existing rows in FK-safe order
      if (restoreMode === 'replace') {
        const delTasks = await supabase.from('tasks').delete().eq('user_id', userId);
        if (delTasks.error) throw delTasks.error;

        if (!linksTableMissing) {
          const delLinks = await supabase.from('saved_links').delete().eq('user_id', userId);
          if (delLinks.error) throw delLinks.error;
        } else {
          localStorage.setItem('saved_links', '[]');
        }

        if (!checklistsTableMissing) {
          const delChecklists = await supabase.from('checklists').delete().eq('user_id', userId);
          if (delChecklists.error) throw delChecklists.error;
        } else {
          localStorage.setItem('saved_checklists', '[]');
        }

        const delProjects = await supabase.from('projects').delete().eq('user_id', userId);
        if (delProjects.error) throw delProjects.error;

        const delContexts = await supabase.from('contexts').delete().eq('user_id', userId);
        if (delContexts.error) throw delContexts.error;
      }

      // 2. Restore contexts & build oldId -> actualId map (handles UNIQUE(user_id, name))
      const contextIdMap = new Map();
      const { data: existingContexts, error: ctxFetchErr } = await supabase
        .from('contexts')
        .select('id, name')
        .eq('user_id', userId);
      if (ctxFetchErr) throw ctxFetchErr;

      const byName = new Map((existingContexts || []).map(c => [c.name.toLowerCase(), c.id]));
      const byId = new Set((existingContexts || []).map(c => c.id));

      for (const ctx of parsedBackup.contexts) {
        const existingIdByName = byName.get((ctx.name || '').toLowerCase());
        if (existingIdByName) {
          contextIdMap.set(ctx.id, existingIdByName);
          await supabase
            .from('contexts')
            .update({ active: ctx.active !== undefined ? ctx.active : true })
            .eq('id', existingIdByName)
            .eq('user_id', userId);
        } else if (byId.has(ctx.id)) {
          contextIdMap.set(ctx.id, ctx.id);
          await supabase
            .from('contexts')
            .update({
              name: ctx.name,
              active: ctx.active !== undefined ? ctx.active : true
            })
            .eq('id', ctx.id)
            .eq('user_id', userId);
        } else {
          const row = {
            id: ctx.id,
            user_id: userId,
            name: ctx.name,
            active: ctx.active !== undefined ? ctx.active : true,
            created_at: ctx.created_at || new Date().toISOString()
          };
          const { data: inserted, error: insErr } = await supabase
            .from('contexts')
            .insert(row)
            .select('id')
            .single();
          if (insErr) throw insErr;
          contextIdMap.set(ctx.id, inserted.id);
          byName.set((ctx.name || '').toLowerCase(), inserted.id);
        }
      }

      // Fallback context in case a task references a missing context
      let fallbackContextId = Array.from(contextIdMap.values())[0] || existingContexts?.[0]?.id;
      if (!fallbackContextId && parsedBackup.tasks.length > 0) {
        const { data: createdFallback, error: fbErr } = await supabase
          .from('contexts')
          .insert({ user_id: userId, name: 'General', active: true })
          .select('id')
          .single();
        if (fbErr) throw fbErr;
        fallbackContextId = createdFallback.id;
      }

      // 3. Restore projects
      const projectIdMap = new Map();
      if (parsedBackup.projects.length > 0) {
        const projectRows = parsedBackup.projects.map(p => ({
          id: p.id,
          user_id: userId,
          name: p.name,
          description: p.description || '',
          active: p.active !== undefined ? p.active : true,
          created_at: p.created_at || new Date().toISOString()
        }));

        const { data: upsertedProjects, error: prjErr } = await supabase
          .from('projects')
          .upsert(projectRows, { onConflict: 'id' })
          .select('id');
        if (prjErr) throw prjErr;

        for (const p of upsertedProjects || []) {
          projectIdMap.set(p.id, p.id);
        }
      }

      // 4. Restore tasks
      if (parsedBackup.tasks.length > 0) {
        const taskRows = parsedBackup.tasks.map(t => ({
          id: t.id,
          user_id: userId,
          title: t.title,
          description: t.description || '',
          status: t.status || 'Inbox',
          context_id: contextIdMap.get(t.context_id) || fallbackContextId,
          project_id: t.project_id ? (projectIdMap.get(t.project_id) || null) : null,
          created_at: t.created_at || new Date().toISOString(),
          completed_at: t.status === 'Completado' ? (t.completed_at || new Date().toISOString()) : null
        }));

        const { error: tskErr } = await supabase
          .from('tasks')
          .upsert(taskRows, { onConflict: 'id' });
        if (tskErr) throw tskErr;
      }

      // 5. Restore saved_links
      if (parsedBackup.saved_links.length > 0) {
        if (linksTableMissing) {
          localStorage.setItem('saved_links', JSON.stringify(parsedBackup.saved_links));
        } else {
          const linkRows = parsedBackup.saved_links.map(l => ({
            id: l.id,
            user_id: userId,
            url: l.url,
            title: l.title || null,
            description: l.description || '',
            read: Boolean(l.read),
            created_at: l.created_at || new Date().toISOString()
          }));

          const { error: lnkErr } = await supabase
            .from('saved_links')
            .upsert(linkRows, { onConflict: 'id' });
          if (lnkErr) throw lnkErr;
        }
      }

      // 6. Restore checklists
      if (parsedBackup.checklists.length > 0) {
        if (checklistsTableMissing) {
          localStorage.setItem('saved_checklists', JSON.stringify(parsedBackup.checklists));
        } else {
          const checklistRows = parsedBackup.checklists.map(c => ({
            id: c.id,
            user_id: userId,
            title: c.title,
            content: c.content || '',
            created_at: c.created_at || new Date().toISOString(),
            updated_at: c.updated_at || new Date().toISOString()
          }));

          const { error: chkErr } = await supabase
            .from('checklists')
            .upsert(checklistRows, { onConflict: 'id' });
          if (chkErr) throw chkErr;
        }
      }

      await onRestoreSuccess?.();
      setConfirmReplace(false);
      setParsedBackup(null);
      setSelectedFileName('');
      if (fileInputRef.current) fileInputRef.current.value = '';

      setFeedback({
        type: 'success',
        text: `Restauración completada (${parsedBackup.tasks.length} tareas, ${parsedBackup.projects.length} proyectos, ${parsedBackup.contexts.length} contextos, ${parsedBackup.saved_links.length} enlaces y ${parsedBackup.checklists.length} listas de chequeo).`
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: `Error al restaurar: ${err.message || 'No se pudo completar la operación.'}`
      });
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="backup-modal-title"
      className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 z-50"
    >
      <div className="bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h3 id="backup-modal-title" className="font-bold text-base sm:text-lg flex items-center gap-2">
            <Database className="w-5 h-5 text-indigo-500" />
            <span>Copia de seguridad local</span>
          </h3>
          <button
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Export Section */}
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/70 space-y-3">
          <div>
            <h4 className="text-sm font-semibold">Exportar copia de seguridad</h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Descarga un archivo <code>.json</code> con {tasks.length} tareas, {projects.length} proyectos, {contexts.length} contextos, {links.length} enlaces y {checklists.length} listas de chequeo.
            </p>
          </div>
          <button
            type="button"
            onClick={handleExport}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition shadow-xs"
          >
            <Download className="w-4 h-4" />
            <span>Descargar copia (.json)</span>
          </button>
        </div>

        {/* Restore Section */}
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/70 space-y-3">
          <div>
            <h4 className="text-sm font-semibold">Restaurar desde archivo</h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Selecciona un archivo <code>.json</code> exportado previamente para recuperar tus datos.
            </p>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border border-dashed border-slate-300 dark:border-slate-600 hover:border-indigo-500 dark:hover:border-indigo-400 bg-white dark:bg-slate-900 transition"
          >
            <Upload className="w-4 h-4 text-indigo-500" />
            <span className="truncate">
              {selectedFileName || 'Seleccionar archivo .json'}
            </span>
          </button>

          {parsedBackup && (
            <div className="space-y-3 pt-1">
              <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
                  <FileJson className="w-4 h-4 text-indigo-500" />
                  <span>Contenido de la copia</span>
                </div>
                {parsedBackup.exported_at && (
                  <p className="text-slate-400">
                    Fecha: {new Date(parsedBackup.exported_at).toLocaleString('es-ES')}
                  </p>
                )}
                <p className="text-slate-600 dark:text-slate-300">
                  {parsedBackup.tasks.length} tareas · {parsedBackup.projects.length} proyectos · {parsedBackup.contexts.length} contextos · {parsedBackup.saved_links.length} enlaces · {parsedBackup.checklists.length} listas de chequeo
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setRestoreMode('merge');
                    setConfirmReplace(false);
                  }}
                  className={`p-2.5 rounded-xl border text-left transition ${
                    restoreMode === 'merge'
                      ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                  }`}
                >
                  <div className="font-semibold">Combinar / Actualizar</div>
                  <div className="text-[11px] opacity-80 mt-0.5">Mantiene los datos actuales y añade o actualiza desde la copia.</div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setRestoreMode('replace');
                    setConfirmReplace(false);
                  }}
                  className={`p-2.5 rounded-xl border text-left transition ${
                    restoreMode === 'replace'
                      ? 'border-rose-500 bg-rose-50/70 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                  }`}
                >
                  <div className="font-semibold">Reemplazar todo</div>
                  <div className="text-[11px] opacity-80 mt-0.5">Borra tus datos actuales y restaura exactamente la copia.</div>
                </button>
              </div>

              {restoreMode === 'replace' && confirmReplace && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Atención: se eliminarán todas tus tareas, proyectos, contextos y enlaces actuales antes de restaurar. Pulsa de nuevo para confirmar.
                  </span>
                </div>
              )}

              <button
                type="button"
                onClick={handleRestore}
                disabled={restoring}
                className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white transition disabled:opacity-60 ${
                  restoreMode === 'replace'
                    ? 'bg-rose-600 hover:bg-rose-500'
                    : 'bg-emerald-600 hover:bg-emerald-500'
                }`}
              >
                {restoring ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Restaurando datos...</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-4 h-4" />
                    <span>
                      {restoreMode === 'replace' && confirmReplace
                        ? 'Confirmar y reemplazar todo'
                        : 'Restaurar datos'}
                    </span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        {feedback && (
          <div
            className={`p-3 rounded-xl text-xs flex items-start gap-2 ${
              feedback.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                : 'bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}
      </div>
    </div>
  );
}
