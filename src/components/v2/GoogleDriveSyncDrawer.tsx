import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Cloud,
  CloudDownload,
  CloudUpload,
  FileJson,
  FolderSync,
  Loader2,
  LogOut,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import type { LivingProject } from '../../types/livingHyperframe';
import { formatBytes } from '../../utils/hyperframeMath';
import type { GoogleAccountProfile } from '../../utils/googleDriveAuth';
import {
  DRIVE_STUDIO_FOLDER_NAME,
  DriveAuthExpiredError,
  buildDriveProjectFileName,
  deleteDriveFile,
  downloadDriveJsonFile,
  ensureStudioFolder,
  findExistingDriveFile,
  listDriveStudioFiles,
  saveJsonToDrive,
  type DriveStudioFile,
} from '../../utils/googleDriveSync';
import { parseProjectBackup, serializeProjectBackup } from '../../utils/projectStorage';

interface GoogleSignInButtonProps {
  onClick: () => void;
  disabled?: boolean;
  label?: string;
  compact?: boolean;
}

/**
 * Official Google Sign-In button styling matching Google Identity branding guidelines.
 */
export function GoogleSignInButton({
  onClick,
  disabled = false,
  label = 'Sign in with Google',
  compact = false,
}: GoogleSignInButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 rounded-lg border border-[#747775]/50 dark:border-slate-600 bg-white dark:bg-[#131314] text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-[#F8F9FA] dark:hover:bg-[#1F2430] active:bg-[#E8EAED] disabled:opacity-50 shadow-xs transition-colors font-medium whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
        compact ? 'px-2.5 py-1.5 text-xs' : 'px-4 py-2.5 text-sm'
      }`}
    >
      <svg
        aria-hidden="true"
        version="1.1"
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 48 48"
        className={compact ? 'w-3.5 h-3.5 shrink-0' : 'w-4 h-4 shrink-0'}
      >
        <path
          fill="#EA4335"
          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
        />
        <path
          fill="#4285F4"
          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
        />
        <path
          fill="#FBBC05"
          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
        />
        <path
          fill="#34A853"
          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
        />
        <path fill="none" d="M0 0h48v48H0z" />
      </svg>
      <span>{label}</span>
    </button>
  );
}

interface PendingConfirmAction {
  kind: 'overwrite-project' | 'delete-file';
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  file?: DriveStudioFile;
  folderId?: string;
  fileName?: string;
  payloadJson?: string;
}

interface GoogleDriveSyncDrawerProps {
  open: boolean;
  onClose: () => void;
  user: GoogleAccountProfile | null;
  accessToken: string | null;
  isSigningIn: boolean;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onTokenExpired: () => void;
  activeProject: LivingProject;
  onLoadDriveProject: (project: LivingProject) => void;
  onNotify: (msg: string) => void;
}

export function GoogleDriveSyncDrawer({
  open,
  onClose,
  user,
  accessToken,
  isSigningIn,
  onSignIn,
  onSignOut,
  onTokenExpired,
  activeProject,
  onLoadDriveProject,
  onNotify,
}: GoogleDriveSyncDrawerProps) {
  const [folderId, setFolderId] = useState<string>('');
  const [files, setFiles] = useState<DriveStudioFile[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [busyAction, setBusyAction] = useState<string>('');
  const [errorText, setErrorText] = useState<string>('');
  const [confirmAction, setConfirmAction] = useState<PendingConfirmAction | null>(null);

  const handleDriveError = useCallback(
    (err: unknown, fallback: string) => {
      if (err instanceof DriveAuthExpiredError) {
        setErrorText(err.message);
        onTokenExpired();
        return;
      }
      setErrorText(err instanceof Error ? err.message : fallback);
    },
    [onTokenExpired]
  );

  const refreshFiles = useCallback(async () => {
    if (!accessToken) return;
    setLoadingFiles(true);
    setErrorText('');
    try {
      const res = await listDriveStudioFiles(accessToken, folderId || undefined);
      setFolderId(res.folderId);
      setFiles(res.files);
    } catch (err) {
      handleDriveError(err, 'Failed to list files from Google Drive.');
    } finally {
      setLoadingFiles(false);
    }
  }, [accessToken, folderId, handleDriveError]);

  useEffect(() => {
    if (open && accessToken) {
      refreshFiles();
    }
    if (!accessToken) {
      setFiles([]);
      setFolderId('');
    }
  }, [open, accessToken, refreshFiles]);

  const handleSaveActiveProject = async () => {
    if (!accessToken) return;
    setBusyAction('saving');
    setErrorText('');
    try {
      const targetFolder = folderId || (await ensureStudioFolder(accessToken));
      setFolderId(targetFolder);
      const fileName = buildDriveProjectFileName(activeProject.slug || activeProject.title);
      const payloadJson = serializeProjectBackup(activeProject);
      const existing = await findExistingDriveFile(accessToken, targetFolder, fileName);

      if (existing) {
        // Explicit user confirmation required before overwriting existing Google Drive data
        setConfirmAction({
          kind: 'overwrite-project',
          title: 'Overwrite existing Drive file?',
          description: `"${existing.name}" already exists in your Google Drive folder "${DRIVE_STUDIO_FOLDER_NAME}" (last updated ${existing.modifiedTime ? new Date(existing.modifiedTime).toLocaleString() : 'earlier'}). Replace its contents with your current "${activeProject.title}" project?`,
          confirmLabel: 'Overwrite File',
          file: existing,
          folderId: targetFolder,
          fileName,
          payloadJson,
        });
        return;
      }

      await saveJsonToDrive(accessToken, targetFolder, fileName, payloadJson);
      await refreshFiles();
      onNotify(`Saved "${fileName}" to Google Drive (${DRIVE_STUDIO_FOLDER_NAME}).`);
    } catch (err) {
      handleDriveError(err, 'Failed to save project to Google Drive.');
    } finally {
      setBusyAction('');
    }
  };

  const handleLoadProjectFile = async (file: DriveStudioFile) => {
    if (!accessToken) return;
    setBusyAction(`load:${file.id}`);
    setErrorText('');
    try {
      const rawJson = await downloadDriveJsonFile(accessToken, file.id);
      const parsed = parseProjectBackup(rawJson);
      if (!parsed.ok) {
        setErrorText(parsed.error);
        return;
      }
      const loaded: LivingProject = {
        ...parsed.project,
        id: `hf-drive-${file.id.slice(0, 12)}-${Date.now()}`,
      };
      onLoadDriveProject(loaded);
      onNotify(`Loaded "${loaded.title}" from Google Drive.`);
      onClose();
    } catch (err) {
      handleDriveError(err, `Failed to load "${file.name}" from Google Drive.`);
    } finally {
      setBusyAction('');
    }
  };

  const handleRequestDeleteFile = (file: DriveStudioFile) => {
    setConfirmAction({
      kind: 'delete-file',
      title: 'Delete file from Google Drive?',
      description: `Permanently delete "${file.name}" from your "${DRIVE_STUDIO_FOLDER_NAME}" Google Drive folder? This action cannot be undone.`,
      confirmLabel: 'Delete Permanently',
      destructive: true,
      file,
    });
  };

  const handleExecuteConfirmedAction = async () => {
    if (!confirmAction || !accessToken) return;
    const action = confirmAction;
    setConfirmAction(null);
    setBusyAction(action.kind);
    setErrorText('');
    try {
      if (action.kind === 'overwrite-project' && action.file && action.folderId && action.fileName && action.payloadJson) {
        await saveJsonToDrive(
          accessToken,
          action.folderId,
          action.fileName,
          action.payloadJson,
          action.file.id
        );
        await refreshFiles();
        onNotify(`Updated "${action.fileName}" in Google Drive.`);
      } else if (action.kind === 'delete-file' && action.file) {
        await deleteDriveFile(accessToken, action.file.id);
        await refreshFiles();
        onNotify(`Deleted "${action.file.name}" from Google Drive.`);
      }
    } catch (err) {
      handleDriveError(err, 'Google Drive operation failed.');
    } finally {
      setBusyAction('');
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Google Account & Drive Sync"
    >
      <div className="w-full max-w-md bg-white dark:bg-[#0E1525] border-l border-slate-200 dark:border-slate-800 h-full flex flex-col shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Cloud className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white truncate">
                Google Drive Sync
              </h2>
              <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                Folder: {DRIVE_STUDIO_FOLDER_NAME}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Google Drive sync drawer"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Account Card */}
          {!user || !accessToken ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-5 space-y-4">
              <div className="space-y-1.5">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {user
                    ? `Reconnect ${user.displayName}'s Google Drive`
                    : 'Sign in with your Google account'}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {user
                    ? 'For your security, Drive access tokens stay in memory only and reset after a page reload. Sign in again to reconnect your Drive folder.'
                    : 'Save and reload Hyperframe projects, Page Composer manifests, and dynamic product vault feeds directly in your own Google Drive. This app only accesses files it creates inside AvEsLuTion_HyperFrame.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <GoogleSignInButton
                  onClick={onSignIn}
                  disabled={isSigningIn}
                  label={
                    isSigningIn
                      ? 'Connecting...'
                      : user
                        ? 'Reconnect Google Drive'
                        : 'Sign in with Google'
                  }
                />
                {user && (
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign out</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName}
                      referrerPolicy="no-referrer"
                      className="w-9 h-9 rounded-full border border-slate-200 dark:border-slate-700 shrink-0"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                      {user.displayName.slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {user.displayName}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {user.email}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign out</span>
                </button>
              </div>

              {/* Sync Active Project Card */}
              <div className="rounded-xl border border-blue-200 dark:border-blue-900/70 bg-blue-50/70 dark:bg-blue-950/25 p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[10px] font-mono uppercase text-blue-700 dark:text-blue-400">
                      Active Studio Project
                    </p>
                    <p className="text-sm font-bold text-slate-900 dark:text-white truncate mt-0.5">
                      {activeProject.title}
                    </p>
                    <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                      {buildDriveProjectFileName(activeProject.slug || activeProject.title)}
                    </p>
                  </div>
                  <FolderSync className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-1" />
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSaveActiveProject}
                    disabled={Boolean(busyAction)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white"
                  >
                    {busyAction === 'saving' || busyAction === 'overwrite-project' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CloudUpload className="w-3.5 h-3.5" />
                    )}
                    <span>Sync Project to Drive</span>
                  </button>
                  <button
                    type="button"
                    onClick={refreshFiles}
                    disabled={loadingFiles}
                    aria-label="Refresh Drive files"
                    className="p-2 rounded-lg border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingFiles ? 'animate-spin' : ''}`} />
                  </button>
                </div>
              </div>

              {/* Synced Drive Files List */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Synced Drive Files ({files.length})
                  </h3>
                  {loadingFiles && (
                    <span className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Syncing...
                    </span>
                  )}
                </div>

                {files.length === 0 && !loadingFiles ? (
                  <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center space-y-1">
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      No synced files yet
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Click “Sync Project to Drive” above or push manifests from Page Composer.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {files.map((file) => (
                      <div
                        key={file.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-3 flex items-center justify-between gap-2.5"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <FileJson className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                              {file.name}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {file.kind === 'project'
                                ? 'Project Backup'
                                : file.kind === 'vault-manifest'
                                  ? 'Vault Manifest'
                                  : file.kind === 'studio-manifest'
                                    ? 'Studio Manifest'
                                    : 'Drive File'}{' '}
                              · {formatBytes(file.sizeBytes)}
                              {file.modifiedTime
                                ? ` · ${new Date(file.modifiedTime).toLocaleDateString()}`
                                : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {file.kind === 'project' && (
                            <button
                              type="button"
                              onClick={() => handleLoadProjectFile(file)}
                              disabled={Boolean(busyAction)}
                              title="Load project into Studio"
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-50"
                            >
                              {busyAction === `load:${file.id}` ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <CloudDownload className="w-3 h-3" />
                              )}
                              <span>Load</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRequestDeleteFile(file)}
                            disabled={Boolean(busyAction)}
                            aria-label={`Delete ${file.name} from Google Drive`}
                            className="p-1.5 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 disabled:opacity-40"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {errorText && (
            <div
              role="alert"
              className="rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 p-3 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-200"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorText}</span>
            </div>
          )}
        </div>
      </div>

      {/* Explicit User Confirmation Modal for Overwrite / Delete Operations */}
      {confirmAction && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="drive-confirm-title"
        >
          <div className="w-full max-w-sm rounded-xl bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-700 p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle
                className={`w-5 h-5 shrink-0 mt-0.5 ${
                  confirmAction.destructive ? 'text-red-500' : 'text-amber-500'
                }`}
              />
              <div className="space-y-1">
                <h3
                  id="drive-confirm-title"
                  className="text-sm font-bold text-slate-900 dark:text-white"
                >
                  {confirmAction.title}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {confirmAction.description}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleExecuteConfirmedAction}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg text-white ${
                  confirmAction.destructive
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                {confirmAction.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
