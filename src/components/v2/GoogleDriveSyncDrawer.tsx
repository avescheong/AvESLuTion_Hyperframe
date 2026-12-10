import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  Check,
  ChevronRight,
  Cloud,
  CloudDownload,
  CloudUpload,
  FileArchive,
  FileCode2,
  FileJson,
  Folder,
  FolderOpen,
  FolderPlus,
  Layers,
  Link2,
  Loader2,
  LogOut,
  Package,
  RefreshCw,
  RotateCcw,
  X,
} from 'lucide-react';
import type { LivingProject, StudioMode } from '../../types/livingHyperframe';
import {
  DRIVE_SUBVIEW_TABS,
  buildPostLoginActions,
  buildResumeActionShortcut,
  getInitialDriveDrawerView,
  getLastDriveAction,
  resolvePostLoginAction,
  saveLastDriveAction,
  type DriveDrawerView,
  type LastDriveAction,
  type PostLoginActionId,
} from '../../utils/driveActionChooser';
import { formatBytes, sanitizeSlug } from '../../utils/hyperframeMath';
import type { GoogleAccountProfile } from '../../utils/googleDriveAuth';
import {
  DRIVE_FOLDER_CHANGED_EVENT,
  DRIVE_FOLDER_MIME,
  DRIVE_STUDIO_FOLDER_NAME,
  DRIVE_SUBFOLDERS,
  DriveAuthExpiredError,
  archiveDriveFile,
  buildDriveProjectFileName,
  createDriveFolder,
  downloadDriveJsonFile,
  ensureStudioFolder,
  extractDriveFolderId,
  findExistingDriveFile,
  getDriveFolderMetadata,
  getSelectedDriveFolder,
  importExternalizedProjectFromDrive,
  listDriveFolderChildren,
  openGoogleDrivePicker,
  saveJsonToDrive,
  setSelectedDriveFolder,
  syncExternalizedProjectToFolder,
  uploadBinaryResumableToDrive,
  type DriveStudioFile,
  type SelectedDriveFolder,
} from '../../utils/googleDriveSync';
import {
  buildProductionSplitZip,
  buildSelfContainedOfflineHtml,
} from '../../utils/livingExporter';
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
  const shortCompactLabel =
    label === 'Sign in with Google'
      ? 'Sign in'
      : label === 'Reconnect Drive'
        ? 'Drive'
        : label;

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className={`inline-flex items-center justify-center gap-1.5 sm:gap-2 rounded-lg border border-[#747775]/50 dark:border-slate-600 bg-white dark:bg-[#131314] text-[#1F1F1F] dark:text-[#E3E3E3] hover:bg-[#F8F9FA] dark:hover:bg-[#1F2430] active:bg-[#E8EAED] disabled:opacity-50 shadow-xs transition-colors font-medium whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
        compact ? 'px-2 sm:px-2.5 py-1.5 text-[11px] sm:text-xs' : 'px-4 py-2.5 text-sm'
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
      {compact ? (
        <>
          <span className="sm:hidden">{shortCompactLabel}</span>
          <span className="hidden sm:inline">{label}</span>
        </>
      ) : (
        <span>{label}</span>
      )}
    </button>
  );
}

interface SaveSelectionState {
  projectJson: boolean;
  externalizedFolder: boolean;
  netlifyZip: boolean;
  previewHtml: boolean;
}

interface PendingConfirmAction {
  kind: 'save-selected' | 'archive-file';
  title: string;
  description: string;
  confirmLabel: string;
  file?: DriveStudioFile;
  destination?: SelectedDriveFolder;
  selection?: SaveSelectionState;
  existingNames?: string[];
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
  studioMode: StudioMode;
  loginSessionId: number;
  onGoToComposer: () => void;
  onLoadDriveProject: (project: LivingProject) => void;
  onProjectDriveSynced?: (projectId: string, syncedAtMs: number) => void;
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
  studioMode,
  loginSessionId,
  onGoToComposer,
  onLoadDriveProject,
  onProjectDriveSynced,
  onNotify,
}: GoogleDriveSyncDrawerProps) {
  const [activeView, setActiveView] = useState<DriveDrawerView>(() => getInitialDriveDrawerView());
  const [selectedFolder, setSelectedFolder] = useState<SelectedDriveFolder | null>(() =>
    getSelectedDriveFolder()
  );
  const [folderItems, setFolderItems] = useState<DriveStudioFile[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [busyAction, setBusyAction] = useState<string>('');
  const [errorText, setErrorText] = useState<string>('');
  const [confirmAction, setConfirmAction] = useState<PendingConfirmAction | null>(null);

  // User-controlled inline folder tools
  const [folderTool, setFolderTool] = useState<'none' | 'create' | 'paste'>('none');
  const [newFolderName, setNewFolderName] = useState('');
  const [pasteFolderInput, setPasteFolderInput] = useState('');

  // User-controlled "What to save" checklist
  const [selection, setSelection] = useState<SaveSelectionState>({
    projectJson: true,
    externalizedFolder: false,
    netlifyZip: false,
    previewHtml: false,
  });

  const projectSlug = sanitizeSlug(activeProject.slug || activeProject.title) || 'hyperframe-project';
  const selectedCount = Object.values(selection).filter(Boolean).length;

  const [lastDriveAction, setLastDriveAction] = useState<LastDriveAction | null>(() =>
    getLastDriveAction()
  );

  const postLoginActions = useMemo(
    () =>
      buildPostLoginActions({
        activeProjectTitle: activeProject.title,
        selectedFolder,
        studioMode,
      }),
    [activeProject.title, selectedFolder, studioMode]
  );

  const resumeShortcut = useMemo(
    () => buildResumeActionShortcut(lastDriveAction, selectedFolder),
    [lastDriveAction, selectedFolder]
  );

  // Always let the user choose what to do whenever they freshly log in or reopen the drawer
  useEffect(() => {
    if (open) {
      setActiveView(getInitialDriveDrawerView());
      setLastDriveAction(getLastDriveAction());
      setFolderTool('none');
      setErrorText('');
    }
  }, [open, loginSessionId]);

  useEffect(() => {
    if (!accessToken) {
      setActiveView(getInitialDriveDrawerView());
    }
  }, [accessToken]);

  const recordResumableAction = useCallback(
    (action: 'save' | 'open' | 'browse', folderName?: string) => {
      const entry = {
        action,
        folderName: folderName || selectedFolder?.name,
        projectTitle: activeProject.title,
      };
      saveLastDriveAction(entry);
      setLastDriveAction({ ...entry, updatedAt: Date.now() });
    },
    [activeProject.title, selectedFolder?.name]
  );

  const handleChooseAction = useCallback(
    (actionId: PostLoginActionId) => {
      setErrorText('');
      const resolved = resolvePostLoginAction(actionId);
      if (resolved.type === 'view') {
        if (resolved.view === 'save' || resolved.view === 'open' || resolved.view === 'browse') {
          recordResumableAction(resolved.view);
        }
        setActiveView(resolved.view);
      } else if (resolved.type === 'composer') {
        onGoToComposer();
      } else {
        onClose();
      }
    },
    [onGoToComposer, onClose, recordResumableAction]
  );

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

  const refreshFolderContents = useCallback(
    async (targetFolder?: SelectedDriveFolder | null) => {
      if (!accessToken) return;
      const folder = targetFolder === undefined ? selectedFolder : targetFolder;
      if (!folder?.id) {
        setFolderItems([]);
        return;
      }
      setLoadingFiles(true);
      setErrorText('');
      try {
        const children = await listDriveFolderChildren(accessToken, folder.id, true);
        setFolderItems(children);
      } catch (err) {
        handleDriveError(err, 'Failed to read contents of the selected Google Drive folder.');
      } finally {
        setLoadingFiles(false);
      }
    },
    [accessToken, selectedFolder, handleDriveError]
  );

  useEffect(() => {
    const syncStoredFolder = () => {
      const latest = getSelectedDriveFolder();
      setSelectedFolder((prev) => {
        if (prev?.id === latest?.id && prev?.name === latest?.name) return prev;
        return latest;
      });
    };
    if (open) {
      syncStoredFolder();
    }
    window.addEventListener(DRIVE_FOLDER_CHANGED_EVENT, syncStoredFolder);
    return () => window.removeEventListener(DRIVE_FOLDER_CHANGED_EVENT, syncStoredFolder);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmAction) {
          setConfirmAction(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, confirmAction, onClose]);

  useEffect(() => {
    if (open && accessToken) {
      if (selectedFolder?.id) {
        void refreshFolderContents(selectedFolder);
      } else {
        setFolderItems([]);
      }
    }
    if (!accessToken) {
      setFolderItems([]);
    }
  }, [open, accessToken, selectedFolder, refreshFolderContents]);

  const applyDestinationFolder = useCallback(async (folder: SelectedDriveFolder) => {
    setSelectedDriveFolder(folder);
    setSelectedFolder(folder);
    setFolderTool('none');
    setErrorText('');
  }, []);

  const handleChooseFolderViaPicker = async () => {
    if (!accessToken) return;
    setBusyAction('picking-folder');
    setErrorText('');
    try {
      const picked = await openGoogleDrivePicker(accessToken, {
        mode: 'folder',
        title: 'Choose where in Google Drive to save or browse',
      });
      if (!picked) return;
      await applyDestinationFolder({ id: picked.id, name: picked.name || 'Selected Folder' });
      onNotify(`Selected Google Drive folder "${picked.name}".`);
    } catch (err) {
      handleDriveError(err, 'Could not open Google Picker for folders.');
    } finally {
      setBusyAction('');
    }
  };

  const handleUseDefaultFolder = async () => {
    if (!accessToken) return;
    setBusyAction('default-folder');
    setErrorText('');
    try {
      const id = await ensureStudioFolder(accessToken, null);
      await applyDestinationFolder({ id, name: DRIVE_STUDIO_FOLDER_NAME });
      onNotify(`Using "${DRIVE_STUDIO_FOLDER_NAME}" folder in Google Drive.`);
    } catch (err) {
      handleDriveError(err, 'Could not open or create default Drive folder.');
    } finally {
      setBusyAction('');
    }
  };

  const handleCreateCustomFolder = async () => {
    if (!accessToken) return;
    const clean = newFolderName.trim();
    if (!clean) {
      setErrorText('Enter a name for your new Google Drive folder.');
      return;
    }
    setBusyAction('creating-folder');
    setErrorText('');
    try {
      const created = await createDriveFolder(accessToken, clean, selectedFolder?.id || null);
      setNewFolderName('');
      await applyDestinationFolder(created);
      onNotify(
        selectedFolder
          ? `Created "${created.name}" inside "${selectedFolder.name}".`
          : `Created "${created.name}" in Google Drive.`
      );
    } catch (err) {
      handleDriveError(err, 'Failed to create new Google Drive folder.');
    } finally {
      setBusyAction('');
    }
  };

  const handlePasteFolderLink = async () => {
    if (!accessToken) return;
    const extracted = extractDriveFolderId(pasteFolderInput);
    if (!extracted) {
      setErrorText('Paste a valid Google Drive folder URL or folder ID.');
      return;
    }
    setBusyAction('resolving-folder');
    setErrorText('');
    try {
      const meta = await getDriveFolderMetadata(accessToken, extracted);
      const folder: SelectedDriveFolder = meta || {
        id: extracted,
        name: `Folder (${extracted.slice(0, 8)}...)`,
      };
      setPasteFolderInput('');
      await applyDestinationFolder(folder);
      onNotify(`Connected Google Drive folder "${folder.name}".`);
    } catch (err) {
      handleDriveError(err, 'Could not access that Google Drive folder ID.');
    } finally {
      setBusyAction('');
    }
  };

  const handleRequestSaveSelected = async () => {
    if (!accessToken || selectedCount === 0) return;
    setBusyAction('checking-save');
    setErrorText('');
    try {
      let target = selectedFolder;
      if (!target) {
        // Let user pick a folder right away if they haven't chosen one yet
        const picked = await openGoogleDrivePicker(accessToken, {
          mode: 'folder',
          title: 'Choose destination folder for your selected files',
        });
        if (!picked) {
          setBusyAction('');
          return;
        }
        target = { id: picked.id, name: picked.name || 'Selected Folder' };
        setSelectedDriveFolder(target);
        setSelectedFolder(target);
      }

      const plannedNames: string[] = [];
      const existingNames: string[] = [];

      if (selection.projectJson) {
        const name = buildDriveProjectFileName(activeProject.slug || activeProject.title);
        plannedNames.push(name);
        if (await findExistingDriveFile(accessToken, target.id, name)) existingNames.push(name);
      }
      if (selection.externalizedFolder) {
        const name = `${projectSlug}/ (binary plates + JSON)`;
        plannedNames.push(name);
        if (await findExistingDriveFile(accessToken, target.id, projectSlug)) {
          existingNames.push(`${projectSlug}/`);
        }
      }
      if (selection.netlifyZip) {
        const name = `${projectSlug}-netlify.zip`;
        plannedNames.push(name);
        if (await findExistingDriveFile(accessToken, target.id, name)) existingNames.push(name);
      }
      if (selection.previewHtml) {
        const name = `${projectSlug}-preview.html`;
        plannedNames.push(name);
        if (await findExistingDriveFile(accessToken, target.id, name)) existingNames.push(name);
      }

      const overwriteNote =
        existingNames.length > 0
          ? ` Existing item(s) to update: ${existingNames.join(', ')}.`
          : '';

      setConfirmAction({
        kind: 'save-selected',
        title: `Save ${plannedNames.length} item${plannedNames.length > 1 ? 's' : ''} to Google Drive?`,
        description: `Destination folder: "${target.name}". Items: ${plannedNames.join(', ')}.${overwriteNote}`,
        confirmLabel: existingNames.length > 0 ? 'Save & Update' : 'Save to Drive',
        destination: target,
        selection: { ...selection },
        existingNames,
      });
    } catch (err) {
      handleDriveError(err, 'Failed to prepare Google Drive save.');
    } finally {
      setBusyAction('');
    }
  };

  const handleOpenAnyFromDrive = async () => {
    if (!accessToken) return;
    setBusyAction('picking-file');
    setErrorText('');
    try {
      const picked = await openGoogleDrivePicker(accessToken, {
        mode: 'file',
        title: 'Choose any .hfproj.json file or project folder to open',
      });
      if (!picked) return;
      if (picked.mimeType === DRIVE_FOLDER_MIME) {
        const loaded = await importExternalizedProjectFromDrive(accessToken, picked.id);
        onLoadDriveProject({
          ...loaded,
          id: `hf-drive-${picked.id.slice(0, 12)}-${Date.now()}`,
        });
        onNotify(`Opened project "${loaded.title}" from "${picked.name}".`);
        onClose();
        return;
      }
      const rawJson = await downloadDriveJsonFile(accessToken, picked.id);
      const parsed = parseProjectBackup(rawJson);
      if (!parsed.ok) {
        setErrorText(`"${picked.name}" is not a valid Hyperframe .hfproj.json project file.`);
        return;
      }
      onLoadDriveProject({
        ...parsed.project,
        id: `hf-drive-${picked.id.slice(0, 12)}-${Date.now()}`,
      });
      onNotify(`Opened "${parsed.project.title}" from Google Drive.`);
      onClose();
    } catch (err) {
      handleDriveError(err, 'Could not open selected item from Google Drive.');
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
      onLoadDriveProject({
        ...parsed.project,
        id: `hf-drive-${file.id.slice(0, 12)}-${Date.now()}`,
      });
      onNotify(`Loaded "${parsed.project.title}" from Google Drive.`);
      onClose();
    } catch (err) {
      handleDriveError(err, `Failed to load "${file.name}" from Google Drive.`);
    } finally {
      setBusyAction('');
    }
  };

  const handleBrowseOrLoadSubfolder = async (folder: DriveStudioFile, mode: 'browse' | 'load') => {
    if (!accessToken) return;
    if (mode === 'browse') {
      await applyDestinationFolder({ id: folder.id, name: folder.name });
      return;
    }
    setBusyAction(`load-folder:${folder.id}`);
    setErrorText('');
    try {
      const loaded = await importExternalizedProjectFromDrive(accessToken, folder.id);
      onLoadDriveProject({
        ...loaded,
        id: `hf-drive-${folder.id.slice(0, 12)}-${Date.now()}`,
      });
      onNotify(`Loaded project bundle "${loaded.title}" from "${folder.name}".`);
      onClose();
    } catch (err) {
      handleDriveError(
        err,
        `Folder "${folder.name}" does not contain a project.hfproj.json file. Click Open to browse inside it.`
      );
    } finally {
      setBusyAction('');
    }
  };

  const handleRequestArchiveFile = (file: DriveStudioFile) => {
    setConfirmAction({
      kind: 'archive-file',
      title: 'Move item to Archive?',
      description: `Move "${file.name}" into "${DRIVE_SUBFOLDERS.archive}/" inside "${selectedFolder?.name || DRIVE_STUDIO_FOLDER_NAME}"? Nothing is permanently deleted.`,
      confirmLabel: 'Move to Archive',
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
      if (action.kind === 'save-selected' && action.destination && action.selection) {
        const dest = action.destination;
        const sel = action.selection;
        const savedSummary: string[] = [];

        if (sel.projectJson) {
          const fileName = buildDriveProjectFileName(activeProject.slug || activeProject.title);
          const payloadJson = serializeProjectBackup(activeProject);
          const existing = await findExistingDriveFile(accessToken, dest.id, fileName);
          await saveJsonToDrive(accessToken, dest.id, fileName, payloadJson, existing?.id);
          savedSummary.push(fileName);
        }

        if (sel.externalizedFolder) {
          const res = await syncExternalizedProjectToFolder(accessToken, dest.id, activeProject);
          savedSummary.push(`${res.slug}/ (${res.uploadedAssets} assets)`);
        }

        if (sel.netlifyZip) {
          const zipBytes = await buildProductionSplitZip(activeProject);
          const zipName = `${projectSlug}-netlify.zip`;
          const existingZip = await findExistingDriveFile(accessToken, dest.id, zipName);
          await uploadBinaryResumableToDrive(
            accessToken,
            dest.id,
            zipName,
            zipBytes,
            'application/zip',
            existingZip?.id
          );
          savedSummary.push(zipName);
        }

        if (sel.previewHtml) {
          const html = await buildSelfContainedOfflineHtml(activeProject);
          const htmlBytes = new TextEncoder().encode(html);
          const htmlName = `${projectSlug}-preview.html`;
          const existingHtml = await findExistingDriveFile(accessToken, dest.id, htmlName);
          await uploadBinaryResumableToDrive(
            accessToken,
            dest.id,
            htmlName,
            htmlBytes,
            'text/html; charset=UTF-8',
            existingHtml?.id
          );
          savedSummary.push(htmlName);
        }

        await refreshFolderContents(dest);
        recordResumableAction('save', dest.name);
        onProjectDriveSynced?.(activeProject.id, Date.now());
        onNotify(`Saved ${savedSummary.join(', ')} to "${dest.name}" in Google Drive.`);
      } else if (action.kind === 'archive-file' && action.file) {
        const rootId = selectedFolder?.id || (await ensureStudioFolder(accessToken));
        await archiveDriveFile(accessToken, rootId, action.file.id, action.file.parentId);
        await refreshFolderContents(selectedFolder);
        onNotify(`Archived "${action.file.name}" into ${DRIVE_SUBFOLDERS.archive}/.`);
      }
    } catch (err) {
      handleDriveError(err, 'Google Drive operation failed.');
    } finally {
      setBusyAction('');
    }
  };

  if (!open) return null;

  const subfolders = folderItems.filter(
    (item) => item.mimeType === DRIVE_FOLDER_MIME && item.name !== DRIVE_SUBFOLDERS.archive
  );
  const regularFiles = folderItems.filter((item) => item.mimeType !== DRIVE_FOLDER_MIME);

  const renderFolderSelectorSection = (heading: string) => (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {heading}
          </p>
          <p className="text-sm font-bold text-slate-900 dark:text-white mt-0.5 truncate">
            {selectedFolder ? selectedFolder.name : 'No folder chosen yet'}
          </p>
        </div>
        {selectedFolder && (
          <button
            type="button"
            onClick={() => refreshFolderContents(selectedFolder)}
            disabled={loadingFiles}
            aria-label="Refresh folder contents"
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingFiles ? 'animate-spin' : ''}`} />
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={handleChooseFolderViaPicker}
          disabled={Boolean(busyAction)}
          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 text-white disabled:opacity-50"
        >
          {busyAction === 'picking-folder' ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <FolderOpen className="w-3.5 h-3.5" />
          )}
          <span>{selectedFolder ? 'Change Folder' : 'Choose Folder in Drive'}</span>
        </button>
        <button
          type="button"
          onClick={() => setFolderTool((t) => (t === 'create' ? 'none' : 'create'))}
          disabled={Boolean(busyAction)}
          className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <FolderPlus className="w-3.5 h-3.5" />
          <span>New</span>
        </button>
        <button
          type="button"
          onClick={() => setFolderTool((t) => (t === 'paste' ? 'none' : 'paste'))}
          disabled={Boolean(busyAction)}
          aria-label="Paste Google Drive folder link or ID"
          className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <Link2 className="w-3.5 h-3.5" />
          <span>Link</span>
        </button>
      </div>

      {!selectedFolder && (
        <button
          type="button"
          onClick={handleUseDefaultFolder}
          disabled={Boolean(busyAction)}
          className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline"
        >
          Or use default “{DRIVE_STUDIO_FOLDER_NAME}” folder
        </button>
      )}

      {folderTool === 'create' && (
        <div className="pt-1 flex items-center gap-2">
          <input
            type="text"
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder={
              selectedFolder
                ? `New subfolder inside ${selectedFolder.name}...`
                : 'New folder name in My Drive...'
            }
            aria-label="New Google Drive folder name"
            className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          />
          <button
            type="button"
            onClick={handleCreateCustomFolder}
            disabled={Boolean(busyAction)}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
          >
            Create
          </button>
        </div>
      )}

      {folderTool === 'paste' && (
        <div className="pt-1 flex items-center gap-2">
          <input
            type="text"
            value={pasteFolderInput}
            onChange={(e) => setPasteFolderInput(e.target.value)}
            placeholder="Paste Google Drive folder URL or ID..."
            aria-label="Google Drive folder URL or ID"
            className="flex-1 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          />
          <button
            type="button"
            onClick={handlePasteFolderLink}
            disabled={Boolean(busyAction)}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
          >
            Use
          </button>
        </div>
      )}
    </section>
  );

  const renderFolderContentsList = (emptyHint: string) => {
    if (!selectedFolder) {
      return (
        <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-5 text-center space-y-1">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            No folder selected to browse
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">{emptyHint}</p>
        </div>
      );
    }

    if (loadingFiles) {
      return (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-5 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading “{selectedFolder.name}”...</span>
        </div>
      );
    }

    if (subfolders.length === 0 && regularFiles.length === 0) {
      return (
        <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-5 text-center space-y-1">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            “{selectedFolder.name}” is empty
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Save a project into this folder or choose a different Google Drive folder.
          </p>
        </div>
      );
    }

    return (
      <div className="space-y-2">
        {subfolders.map((folder) => (
          <div
            key={folder.id}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-3 flex items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Folder className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {folder.name}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Folder
                  {folder.modifiedTime
                    ? ` · ${new Date(folder.modifiedTime).toLocaleDateString()}`
                    : ''}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => handleBrowseOrLoadSubfolder(folder, 'browse')}
                disabled={Boolean(busyAction)}
                className="px-2 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Open
              </button>
              <button
                type="button"
                onClick={() => handleBrowseOrLoadSubfolder(folder, 'load')}
                disabled={Boolean(busyAction)}
                title="Load if this folder contains project.hfproj.json"
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-50"
              >
                {busyAction === `load-folder:${folder.id}` ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Check className="w-3 h-3" />
                )}
                <span>Load</span>
              </button>
            </div>
          </div>
        ))}

        {regularFiles.map((file) => (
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
                <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {formatBytes(file.sizeBytes)}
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
                onClick={() => handleRequestArchiveFile(file)}
                disabled={Boolean(busyAction)}
                aria-label={`Archive ${file.name} to ${DRIVE_SUBFOLDERS.archive}`}
                title={`Move to ${DRIVE_SUBFOLDERS.archive}`}
                className="p-1.5 rounded-md text-slate-400 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/50 disabled:opacity-40"
              >
                <Archive className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Google Account & Drive Sync"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-md bg-white dark:bg-[#0E1525] border-l border-slate-200 dark:border-slate-800 h-full flex flex-col shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Cloud className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white truncate">
                Google Drive
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {!user || !accessToken
                  ? 'Sign in and choose what to do'
                  : activeView === 'choose'
                    ? selectedFolder
                      ? `Connected · ${selectedFolder.name}`
                      : 'Signed in · Choose an action below'
                    : selectedFolder
                      ? `Folder: ${selectedFolder.name}`
                      : 'Choose any folder & files'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Google Drive drawer"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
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
                    ? 'For your security, Drive sessions stay in memory only and reset on reload. Sign in again, then choose what you want to do.'
                    : 'Sign in first, then choose what you want to do — save your current project, open an existing file from Drive, manage folders, or keep working in Studio.'}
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
              {/* Signed-In Account Bar */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName}
                      referrerPolicy="no-referrer"
                      className="w-8 h-8 rounded-full border border-slate-200 dark:border-slate-700 shrink-0"
                    />
                  ) : (
                    <div className="w-8 h-8 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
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

              {activeView === 'choose' ? (
                /* POST-LOGIN ACTION CHOOSER */
                <section aria-label="Choose what to do with Google Drive" className="space-y-4">
                  <div className="space-y-1">
                    <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                      What would you like to do?
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      Your Google account is connected. Nothing is uploaded or changed until you
                      pick an action and confirm.
                    </p>
                  </div>

                  {resumeShortcut && (
                    <button
                      type="button"
                      onClick={() => handleChooseAction(resumeShortcut.action)}
                      className="w-full text-left rounded-xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/70 dark:bg-emerald-950/30 hover:bg-emerald-50 dark:hover:bg-emerald-950/45 p-3 transition-colors flex items-center gap-3 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    >
                      <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                        <RotateCcw className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                          Resume Last Action
                        </p>
                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {resumeShortcut.title}
                        </p>
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                          {resumeShortcut.subtitle}
                        </p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-emerald-700 dark:text-emerald-300 shrink-0 transition-transform group-hover:translate-x-0.5" />
                    </button>
                  )}

                  <div className="space-y-2.5">
                    {postLoginActions.map((option) => {
                      const Icon =
                        option.id === 'save'
                          ? CloudUpload
                          : option.id === 'open'
                            ? CloudDownload
                            : option.id === 'browse'
                              ? FolderOpen
                              : Layers;

                      return (
                        <button
                          key={option.id}
                          type="button"
                          onClick={() => handleChooseAction(option.id)}
                          className={`w-full text-left rounded-xl border p-3.5 transition-colors flex items-start gap-3 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                            option.primary
                              ? 'border-blue-200 dark:border-blue-800/80 bg-blue-50/50 dark:bg-blue-950/25 hover:bg-blue-50 dark:hover:bg-blue-950/40'
                              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                          }`}
                        >
                          <div
                            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                              option.primary
                                ? 'bg-blue-600 text-white'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-slate-900 dark:text-white">
                                {option.title}
                              </span>
                              <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200 shrink-0 transition-transform group-hover:translate-x-0.5" />
                            </div>
                            <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                              {option.description}
                            </p>
                            {option.meta && (
                              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                                {option.meta}
                              </p>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => handleChooseAction('continue')}
                      className="w-full py-2.5 px-3 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-900 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    >
                      Just keep working in Studio
                    </button>
                  </div>
                </section>
              ) : (
                <>
                  {/* Sub-view Navigation Header */}
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveView('choose');
                        setFolderTool('none');
                        setErrorText('');
                      }}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors rounded-md py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>All options</span>
                    </button>

                    <div
                      role="tablist"
                      aria-label="Google Drive task"
                      className="inline-flex items-center rounded-lg bg-slate-100 dark:bg-slate-900 p-0.5 border border-slate-200 dark:border-slate-800"
                    >
                      {DRIVE_SUBVIEW_TABS.map((tab) => {
                        const isSelected = activeView === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            role="tab"
                            aria-selected={isSelected}
                            onClick={() => {
                              setActiveView(tab.id);
                              setErrorText('');
                            }}
                            className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                              isSelected
                                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                            }`}
                          >
                            {tab.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* SAVE VIEW */}
                  {activeView === 'save' && (
                    <div className="space-y-4">
                      {renderFolderSelectorSection('Destination folder')}

                      <section className="rounded-xl border border-blue-200 dark:border-blue-900/70 bg-blue-50/50 dark:bg-blue-950/20 p-4 space-y-3">
                        <div>
                          <p className="text-xs font-bold text-slate-900 dark:text-white">
                            Choose what to save · {activeProject.title}
                          </p>
                          <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                            Pick the exact files you want to upload into your chosen folder.
                          </p>
                        </div>

                        <div className="space-y-2">
                          <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/70 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={selection.projectJson}
                              onChange={(e) =>
                                setSelection((s) => ({ ...s, projectJson: e.target.checked }))
                              }
                              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                                <FileJson className="w-3.5 h-3.5 text-cyan-600 shrink-0" />
                                <span>Project Backup (.hfproj.json)</span>
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                Editable Studio project file you can reload on any device.
                              </p>
                            </div>
                          </label>

                          <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/70 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={selection.externalizedFolder}
                              onChange={(e) =>
                                setSelection((s) => ({
                                  ...s,
                                  externalizedFolder: e.target.checked,
                                }))
                              }
                              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                                <Package className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                                <span>Binary Assets Folder ({projectSlug}/)</span>
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                Separate WebP/PNG plates, mask &amp; lean JSON for external tools or
                                VMs.
                              </p>
                            </div>
                          </label>

                          <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/70 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={selection.netlifyZip}
                              onChange={(e) =>
                                setSelection((s) => ({ ...s, netlifyZip: e.target.checked }))
                              }
                              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                                <FileArchive className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                <span>Netlify Website ZIP (.zip)</span>
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                Production split-asset website bundle ready to deploy.
                              </p>
                            </div>
                          </label>

                          <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/70 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={selection.previewHtml}
                              onChange={(e) =>
                                setSelection((s) => ({ ...s, previewHtml: e.target.checked }))
                              }
                              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                                <FileCode2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                                <span>Offline Preview HTML (.html)</span>
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                Single self-contained HTML file that opens offline in any browser.
                              </p>
                            </div>
                          </label>
                        </div>

                        <button
                          type="button"
                          onClick={handleRequestSaveSelected}
                          disabled={Boolean(busyAction) || selectedCount === 0}
                          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white"
                        >
                          {busyAction === 'save-selected' || busyAction === 'checking-save' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <CloudUpload className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {selectedCount === 0
                              ? 'Select at least one item'
                              : selectedFolder
                                ? `Save ${selectedCount} Item${selectedCount > 1 ? 's' : ''} to "${selectedFolder.name}"`
                                : `Choose Folder & Save ${selectedCount} Item${selectedCount > 1 ? 's' : ''}`}
                          </span>
                        </button>
                      </section>
                    </div>
                  )}

                  {/* OPEN VIEW */}
                  {activeView === 'open' && (
                    <div className="space-y-4">
                      <section className="rounded-xl border border-blue-200 dark:border-blue-900/70 bg-blue-50/50 dark:bg-blue-950/20 p-4 space-y-3">
                        <div className="space-y-1">
                          <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                            Open from anywhere in Google Drive
                          </h3>
                          <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                            Pick any .hfproj.json backup file or an externalized project folder to
                            load it directly into Studio.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleOpenAnyFromDrive}
                          disabled={Boolean(busyAction)}
                          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white"
                        >
                          {busyAction === 'picking-file' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <CloudDownload className="w-3.5 h-3.5" />
                          )}
                          <span>Pick File or Folder in Google Drive</span>
                        </button>
                      </section>

                      <section className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                            {selectedFolder
                              ? `Items in "${selectedFolder.name}"`
                              : 'Browse a folder to load'}
                          </h3>
                          <button
                            type="button"
                            onClick={handleChooseFolderViaPicker}
                            disabled={Boolean(busyAction)}
                            className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50"
                          >
                            {selectedFolder ? 'Change folder' : 'Choose folder'}
                          </button>
                        </div>
                        {renderFolderContentsList(
                          'Click "Pick File or Folder in Google Drive" above, or choose a folder to browse its saved projects.'
                        )}
                      </section>
                    </div>
                  )}

                  {/* BROWSE / FOLDERS VIEW */}
                  {activeView === 'browse' && (
                    <div className="space-y-4">
                      {renderFolderSelectorSection('Active Google Drive folder')}

                      <section className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                            Folder contents
                          </h3>
                          {selectedFolder && (
                            <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              {subfolders.length + regularFiles.length} item
                              {subfolders.length + regularFiles.length === 1 ? '' : 's'}
                            </span>
                          )}
                        </div>
                        {renderFolderContentsList(
                          'Choose a folder above, create a new one, or paste a Google Drive folder link to inspect its contents.'
                        )}
                      </section>
                    </div>
                  )}
                </>
              )}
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

      {/* Explicit User Confirmation Modal */}
      {confirmAction && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="drive-confirm-title"
        >
          <div className="w-full max-w-sm rounded-xl bg-white dark:bg-[#0E1525] border border-slate-200 dark:border-slate-700 p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-amber-500" />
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
                className="px-3.5 py-1.5 text-xs font-semibold rounded-lg text-white bg-blue-600 hover:bg-blue-700"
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
