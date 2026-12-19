import React, { useMemo, useState } from 'react';
import {
  ListChecks, Plus, Search, RotateCcw, Edit3, Trash2, X, Eye, Code2, AlertTriangle, List, Minimize2
} from 'lucide-react';
import MarkdownRenderer from './MarkdownRenderer';

function countCheckboxes(markdown = '') {
  const lines = markdown.split('\n');
  let total = 0;
  let checked = 0;
  let inCodeBlock = false;

  for (const line of lines) {
    const trimmed = line.trimStart();
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      inCodeBlock = !inCodeBlock;
      continue;
    }
    if (inCodeBlock) continue;

    const match = line.match(/^\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[([ xX])\](?:\s|$)/);
    if (match) {
      total += 1;
      if (match[1] !== ' ') checked += 1;
    }
  }

  return { total, checked };
}

function resetCheckboxes(markdown = '') {
  const lines = markdown.split('\n');
  let inCodeBlock = false;

  return lines
    .map((line) => {
      const trimmed = line.trimStart();
      if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
        inCodeBlock = !inCodeBlock;
        return line;
      }
      if (inCodeBlock) return line;

      return line.replace(
        /^(\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[)[xX](\](?:\s|$).*)$/,
        '$1 $2'
      );
    })
    .join('\n');
}

const DEFAULT_TEMPLATE = `### Documentación\n- [ ] DNI / Pasaporte\n- [ ] Billetes y reservas\n\n### Equipaje\n- [ ] Cargador del móvil\n- [ ] Neceser`;

export default function ChecklistsView({
  checklists = [],
  checklistsTableMissing = false,
  onCreateChecklist,
  onUpdateChecklist,
  onDeleteChecklist
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [isCompact, setIsCompact] = useState(
    () => localStorage.getItem('checklists_compact') === 'true'
  );
  const [expandedId, setExpandedId] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingChecklist, setEditingChecklist] = useState(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [previewMode, setPreviewMode] = useState(false);
  const [saving, setSaving] = useState(false);

  const filteredChecklists = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return checklists;
    return checklists.filter(
      (c) =>
        (c.title || '').toLowerCase().includes(q) ||
        (c.content || '').toLowerCase().includes(q)
    );
  }, [checklists, searchQuery]);

  const openCreateModal = () => {
    setEditingChecklist(null);
    setTitle('');
    setContent('');
    setPreviewMode(false);
    setIsModalOpen(true);
  };

  const openEditModal = (item) => {
    setEditingChecklist(item);
    setTitle(item.title || '');
    setContent(item.content || '');
    setPreviewMode(false);
    setIsModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      if (editingChecklist) {
        await onUpdateChecklist(editingChecklist.id, {
          title: title.trim(),
          content
        });
      } else {
        await onCreateChecklist({
          title: title.trim(),
          content
        });
      }
      setIsModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async (item) => {
    const nextContent = resetCheckboxes(item.content || '');
    if (nextContent !== item.content) {
      await onUpdateChecklist(item.id, { content: nextContent });
    }
  };

  const handleDelete = async (item) => {
    if (window.confirm(`¿Eliminar la lista fija "${item.title}"?`)) {
      await onDeleteChecklist(item.id);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-semibold flex items-center gap-2">
            <ListChecks className="w-5 h-5 text-indigo-500" />
            <span>Listas de Chequeo Permanentes</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Plantillas reutilizables en Markdown (maleta, cámara, recetas...). Marca las casillas y reinícialas cuando las vuelvas a necesitar.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => {
              setIsCompact((prev) => {
                const next = !prev;
                localStorage.setItem('checklists_compact', String(next));
                return next;
              });
              setExpandedId(null);
            }}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-medium border transition ${
              isCompact
                ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-500/40 text-indigo-600 dark:text-indigo-300'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
            title="Alternar entre vista normal y vista resumida (solo títulos)"
          >
            <List className="w-4 h-4" />
            <span>Vista resumida</span>
          </button>

          <button
            onClick={openCreateModal}
            className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium transition shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Nueva lista</span>
          </button>
        </div>
      </div>

      {checklistsTableMissing && (
        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            La tabla <code>checklists</code> aún no existe en Supabase. Tus listas se están guardando temporalmente en este navegador (<code>localStorage</code>). Ejecuta el bloque de <code>checklists</code> de <code>supabase/schema.sql</code> para sincronizarlas en la nube.
          </span>
        </div>
      )}

      {/* Search */}
      <div className="relative max-w-md">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          placeholder="Buscar lista de chequeo..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full pl-9 pr-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl outline-none focus:ring-2 ring-indigo-500/40"
        />
      </div>

      {/* Checklists Grid */}
      {filteredChecklists.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center space-y-2">
          <ListChecks className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
          <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
            {searchQuery.trim()
              ? 'No hay listas que coincidan con tu búsqueda.'
              : 'Todavía no tienes listas de chequeo fijas.'}
          </p>
          {!searchQuery.trim() && (
            <p className="text-xs text-slate-400">
              Crea una para tu próxima maleta de viaje, equipo fotográfico o receta favorita.
            </p>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
          {filteredChecklists.map((item) => {
            const isExpanded = expandedId === item.id;
            const isCompactCard = isCompact && !isExpanded;

            if (isCompactCard) {
              return (
                <div
                  key={item.id}
                  onClick={() => setExpandedId(item.id)}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-500/60 rounded-xl px-4 py-2.5 shadow-xs transition-all duration-150 cursor-pointer"
                  title="Clic para abrir y expandir esta lista"
                >
                  <h3 className="font-medium text-sm text-slate-900 dark:text-slate-100 leading-snug">
                    {item.title}
                  </h3>
                </div>
              );
            }

            const { total, checked } = countCheckboxes(item.content);
            const pct = total > 0 ? Math.round((checked / total) * 100) : 0;

            return (
              <div
                key={item.id}
                className={`bg-white dark:bg-slate-900 border rounded-2xl p-4 shadow-sm flex flex-col gap-3 ${
                  isCompact && isExpanded
                    ? 'border-indigo-500 ring-2 ring-indigo-500/30'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                {/* Card Header */}
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3
                      onClick={() => isCompact && setExpandedId(null)}
                      className={`font-semibold text-sm sm:text-base text-slate-900 dark:text-slate-100 leading-snug ${
                        isCompact ? 'cursor-pointer hover:text-indigo-500' : ''
                      }`}
                    >
                      {item.title}
                    </h3>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {total > 0 && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                            checked === total
                              ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                              : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300'
                          }`}
                        >
                          {checked}/{total}
                        </span>
                      )}
                      {isCompact && isExpanded && (
                        <button
                          type="button"
                          onClick={() => setExpandedId(null)}
                          className="p-1 text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/70 rounded-lg hover:bg-indigo-100 dark:hover:bg-indigo-900/70 transition"
                          title="Contraer a vista resumida"
                        >
                          <Minimize2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {total > 0 && (
                    <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          checked === total ? 'bg-emerald-500' : 'bg-indigo-500'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  )}
                </div>

                {/* Rendered Markdown with clickable checkboxes */}
                <div className="p-3 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                  {item.content?.trim() ? (
                    <MarkdownRenderer
                      content={item.content}
                      onToggleContent={(newContent) =>
                        onUpdateChecklist(item.id, { content: newContent })
                      }
                    />
                  ) : (
                    <p className="text-xs italic text-slate-400">Lista vacía. Pulsa editar para añadir elementos en Markdown.</p>
                  )}
                </div>

                {/* Card Actions */}
                <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => handleReset(item)}
                    disabled={checked === 0}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none transition"
                    title="Desmarcar todas las casillas"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reiniciar checks</span>
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditModal(item)}
                      className="p-1.5 text-slate-400 hover:text-indigo-500 rounded-lg transition"
                      title="Editar lista"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(item)}
                      className="p-1.5 text-slate-400 hover:text-rose-500 rounded-lg transition"
                      title="Eliminar lista"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      {isModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 z-50"
        >
          <div className="bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl max-w-xl w-full p-5 sm:p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base sm:text-lg flex items-center gap-2">
                <ListChecks className="w-5 h-5 text-indigo-500" />
                <span>{editingChecklist ? 'Editar lista de chequeo' : 'Nueva lista de chequeo'}</span>
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Título de la lista
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej. Maleta de viaje, Bolsa cámara de fotos..."
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm outline-none focus:ring-2 ring-indigo-500/50"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Contenido en Markdown (<code>- [ ] ítem</code>)
                  </label>
                  <div className="flex items-center gap-2">
                    {!content.trim() && (
                      <button
                        type="button"
                        onClick={() => setContent(DEFAULT_TEMPLATE)}
                        className="text-[11px] font-medium text-indigo-500 hover:text-indigo-400"
                      >
                        Insertar plantilla
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setPreviewMode(!previewMode)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                    >
                      {previewMode ? (
                        <>
                          <Code2 className="w-3.5 h-3.5" />
                          <span>Editar</span>
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" />
                          <span>Vista previa</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {previewMode ? (
                  <div className="min-h-[200px] max-h-72 overflow-y-auto p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                    {content.trim() ? (
                      <MarkdownRenderer content={content} />
                    ) : (
                      <p className="text-xs italic text-slate-400">Sin contenido para previsualizar.</p>
                    )}
                  </div>
                ) : (
                  <textarea
                    rows={8}
                    placeholder={'### Categoría\n- [ ] Primer elemento\n- [ ] Segundo elemento'}
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs sm:text-sm font-mono outline-none focus:ring-2 ring-indigo-500/50 resize-y"
                  />
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-sm font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving || !title.trim()}
                  className="px-4 py-2 rounded-xl text-sm font-semibold bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-60"
                >
                  {saving ? 'Guardando...' : editingChecklist ? 'Guardar cambios' : 'Crear lista'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
