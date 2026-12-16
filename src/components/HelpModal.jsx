import React from 'react';
import { X, HelpCircle } from 'lucide-react';
import MarkdownRenderer from './MarkdownRenderer';
import helpContent from '../../HELP.md?raw';

export default function HelpModal({ isOpen, onClose }) {
  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="help-modal-title"
      className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4 z-50"
    >
      <div className="bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl max-w-3xl w-full max-h-[88vh] flex flex-col shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 sm:px-6 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <h3 id="help-modal-title" className="font-bold text-base sm:text-lg flex items-center gap-2">
            <HelpCircle className="w-5 h-5 text-sky-500" />
            <span>Ayuda y Documentación</span>
          </h3>
          <button
            onClick={onClose}
            aria-label="Cerrar ayuda"
            className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto flex-1">
          <MarkdownRenderer content={helpContent} className="text-sm space-y-2.5" />
        </div>

        <div className="px-5 py-3 sm:px-6 border-t border-slate-200 dark:border-slate-800 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
