import React, { useEffect } from 'react';
import {
  BookmarkPlus,
  CopyPlus,
  Download,
  FolderOpen,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { LivingProject } from '../../types/livingHyperframe';

interface ProjectsDrawerProps {
  open: boolean;
  projects: LivingProject[];
  activeProjectId: string;
  onClose: () => void;
  onSelectProject: (project: LivingProject) => void;
  onNewFromReference: () => void;
  onSaveAsTemplate: (project: LivingProject) => void;
  onDuplicateProject: (project: LivingProject) => void;
  onDeleteProject: (id: string) => void;
  onExportBackup: (project: LivingProject) => void;
  onImportBackup: (file: File) => void;
}

export function ProjectsDrawer({
  open,
  projects,
  activeProjectId,
  onClose,
  onSelectProject,
  onNewFromReference,
  onSaveAsTemplate,
  onDuplicateProject,
  onDeleteProject,
  onExportBackup,
  onImportBackup,
}: ProjectsDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Saved Living Hyperframe Projects"
        className="relative z-10 w-full max-w-md bg-white dark:bg-[#0B1120] border-l border-slate-200 dark:border-slate-800 h-full flex flex-col shadow-2xl"
      >
        <div className="h-14 px-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <FolderOpen className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              IndexedDB Projects ({projects.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close projects drawer"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onNewFromReference}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Reference Project</span>
          </button>

          <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap">
            <Upload className="w-3.5 h-3.5" />
            <span>Import .hfproj</span>
            <input
              type="file"
              accept=".json,.hfproj.json"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onImportBackup(f);
                e.target.value = '';
              }}
            />
          </label>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {projects.map((proj) => {
            const isActive = proj.id === activeProjectId;
            const loadedFrames = proj.stages.filter((s) => Boolean(s.imageSrc)).length;
            return (
              <div
                key={proj.id}
                className={`p-3.5 rounded-xl border transition-colors ${
                  isActive
                    ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1525]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectProject(proj);
                      onClose();
                    }}
                    className="text-left min-w-0 flex-1"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {proj.title}
                      </span>
                      {isActive && (
                        <span className="text-[10px] font-mono font-semibold text-blue-600 dark:text-blue-400 shrink-0">
                          ACTIVE
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                      {proj.stages.length} stages · {loadedFrames} loaded · {proj.scrollRunwayVh}vh
                    </p>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSaveAsTemplate(proj)}
                      disabled={loadedFrames < 2}
                      aria-label={`Save ${proj.title} as Reference Template`}
                      title="Save as Reference Template"
                      className="p-1.5 rounded hover:bg-blue-100 dark:hover:bg-blue-950 disabled:opacity-30 text-slate-500 hover:text-blue-600 dark:hover:text-blue-400"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onExportBackup(proj)}
                      aria-label={`Export ${proj.title} backup`}
                      title="Export .hfproj.json"
                      className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDuplicateProject(proj)}
                      aria-label={`Duplicate ${proj.title}`}
                      title="Duplicate project"
                      className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                    >
                      <CopyPlus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteProject(proj.id)}
                      disabled={projects.length <= 1}
                      aria-label={`Delete ${proj.title}`}
                      title="Delete project"
                      className="p-1.5 rounded hover:bg-red-100 dark:hover:bg-red-950 disabled:opacity-30 text-slate-500 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </aside>
    </div>
  );
}
