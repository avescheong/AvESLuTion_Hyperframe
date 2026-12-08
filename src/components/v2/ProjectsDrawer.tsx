import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Cloud,
  CopyPlus,
  Download,
  FolderOpen,
  Image as ImageIcon,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { LivingProject } from '../../types/livingHyperframe';
import { filterProjectsByQuery } from '../../utils/studioWorkspaceUtils';

interface ProjectsDrawerProps {
  open: boolean;
  projects: LivingProject[];
  activeProjectId: string;
  onClose: () => void;
  onSelectProject: (project: LivingProject) => void;
  onRenameProject: (projectId: string, nextTitle: string) => void;
  onNewFromReference: () => void;
  onSaveAsTemplate: (project: LivingProject) => void;
  onDuplicateProject: (project: LivingProject) => void;
  onDeleteProject: (id: string) => void;
  onExportBackup: (project: LivingProject) => void;
  onImportBackup: (file: File) => void;
  onOpenDriveSync: () => void;
}

export function ProjectsDrawer({
  open,
  projects,
  activeProjectId,
  onClose,
  onSelectProject,
  onRenameProject,
  onNewFromReference,
  onSaveAsTemplate,
  onDuplicateProject,
  onDeleteProject,
  onExportBackup,
  onImportBackup,
  onOpenDriveSync,
}: ProjectsDrawerProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const renameInputRef = useRef<HTMLInputElement | null>(null);

  const filteredProjects = useMemo(
    () => filterProjectsByQuery(projects, searchQuery),
    [projects, searchQuery]
  );

  useEffect(() => {
    if (!open) {
      setSearchQuery('');
      setRenamingId(null);
      setConfirmDeleteId(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (renamingId) {
          setRenamingId(null);
        } else if (confirmDeleteId) {
          setConfirmDeleteId(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, renamingId, confirmDeleteId, onClose]);

  useEffect(() => {
    if (renamingId) {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }
  }, [renamingId]);

  if (!open) return null;

  const commitInlineRename = (projectId: string, originalTitle: string) => {
    const trimmed = renameDraft.trim();
    setRenamingId(null);
    if (trimmed && trimmed !== originalTitle) {
      onRenameProject(projectId, trimmed);
    }
  };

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
        aria-label="My Projects"
        className="relative z-10 w-full max-w-md bg-white dark:bg-[#0B1120] border-l border-slate-200 dark:border-slate-800 h-full flex flex-col shadow-2xl"
      >
        <div className="h-14 px-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <FolderOpen className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              My Projects ({projects.length})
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

        {/* Quick Actions + Search */}
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onNewFromReference}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Project</span>
            </button>

            <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap">
              <Upload className="w-3.5 h-3.5" />
              <span>Import</span>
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

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenDriveSync();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
            >
              <Cloud className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Drive</span>
            </button>
          </div>

          <div className="relative">
            <Search
              aria-hidden="true"
              className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search projects..."
              aria-label="Search projects"
              className="w-full pl-8 pr-8 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white dark:focus:bg-slate-950"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear project search"
                className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 absolute right-1.5 top-1/2 -translate-y-1/2"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        {/* Project List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {filteredProjects.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center space-y-2">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                No projects match “{searchQuery}”
              </p>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
              >
                Show all projects
              </button>
            </div>
          ) : (
            filteredProjects.map((proj) => {
              const isActive = proj.id === activeProjectId;
              const loadedFrames = proj.stages.filter((s) => Boolean(s.imageSrc)).length;
              const previewThumb =
                proj.stages[0]?.imageSrc ||
                proj.aspectSets?.['16:9']?.stages[0]?.imageSrc ||
                proj.aspectSets?.['9:16']?.stages[0]?.imageSrc ||
                '';
              const isEditingThis = renamingId === proj.id;
              const isConfirmingDelete = confirmDeleteId === proj.id;

              return (
                <div
                  key={proj.id}
                  className={`p-3 rounded-xl border transition-colors space-y-2.5 ${
                    isActive
                      ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1525]'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    {/* KF1 Thumbnail */}
                    <button
                      type="button"
                      onClick={() => {
                        onSelectProject(proj);
                        onClose();
                      }}
                      aria-label={`Open ${proj.title}`}
                      className="w-16 h-10 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 overflow-hidden shrink-0 flex items-center justify-center"
                    >
                      {previewThumb ? (
                        <img
                          src={previewThumb}
                          alt=""
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <ImageIcon className="w-4 h-4 text-slate-400" />
                      )}
                    </button>

                    {/* Title & Meta */}
                    <div className="min-w-0 flex-1">
                      {isEditingThis ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            ref={renameInputRef}
                            type="text"
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onBlur={() => commitInlineRename(proj.id, proj.title)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                commitInlineRename(proj.id, proj.title);
                              } else if (e.key === 'Escape') {
                                e.preventDefault();
                                setRenamingId(null);
                              }
                            }}
                            aria-label={`New name for ${proj.title}`}
                            className="flex-1 min-w-0 px-2 py-1 text-xs font-semibold rounded-md border border-blue-500 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => commitInlineRename(proj.id, proj.title)}
                            aria-label="Save project name"
                            className="p-1 rounded-md bg-blue-600 text-white hover:bg-blue-700 shrink-0"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            onSelectProject(proj);
                            onClose();
                          }}
                          className="text-left min-w-0 w-full"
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
                          <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                            {proj.stages.length} stages · {loadedFrames}/{proj.stages.length} frames
                            {' · '}
                            {proj.scrollRunwayVh}vh
                          </p>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Action Row / Safe Delete Confirmation */}
                  {isConfirmingDelete ? (
                    <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-red-700 dark:text-red-400">
                        Delete this project?
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            onDeleteProject(proj.id);
                          }}
                          className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-red-600 hover:bg-red-700 text-white"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteId(null);
                          setRenamingId(proj.id);
                          setRenameDraft(proj.title);
                        }}
                        aria-label={`Rename ${proj.title}`}
                        title="Rename project"
                        className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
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
                        onClick={() => {
                          setRenamingId(null);
                          setConfirmDeleteId(proj.id);
                        }}
                        disabled={projects.length <= 1}
                        aria-label={`Delete ${proj.title}`}
                        title="Delete project"
                        className="p-1.5 rounded hover:bg-red-100 dark:hover:bg-red-950 disabled:opacity-30 text-slate-500 hover:text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
