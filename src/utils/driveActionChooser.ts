import type { StudioMode } from '../types/livingHyperframe';
import type { SelectedDriveFolder } from './googleDriveSync';

export type DriveDrawerView = 'choose' | 'save' | 'open' | 'browse';

export type PostLoginActionId = 'save' | 'open' | 'browse' | 'composer' | 'continue';

export interface PostLoginActionOption {
  id: Exclude<PostLoginActionId, 'continue'>;
  title: string;
  description: string;
  meta?: string;
  primary?: boolean;
}

export interface DriveActionContext {
  activeProjectTitle: string;
  selectedFolder: SelectedDriveFolder | null;
  studioMode: StudioMode;
}

export type DriveActionResolution =
  | { type: 'view'; view: DriveDrawerView }
  | { type: 'composer' }
  | { type: 'close' };

export const DRIVE_SUBVIEW_TABS: { id: Exclude<DriveDrawerView, 'choose'>; label: string }[] = [
  { id: 'save', label: 'Save' },
  { id: 'open', label: 'Open' },
  { id: 'browse', label: 'Folders' },
];

export function getInitialDriveDrawerView(): DriveDrawerView {
  return 'choose';
}

export function buildPostLoginActions(ctx: DriveActionContext): PostLoginActionOption[] {
  const cleanTitle = ctx.activeProjectTitle.trim() || 'Untitled Project';
  const folderName = ctx.selectedFolder?.name?.trim() || '';

  return [
    {
      id: 'save',
      title: 'Save current project to Drive',
      description: folderName
        ? `Choose which files (.hfproj.json, binary assets, ZIP, or HTML) to save into "${folderName}".`
        : 'Pick a Drive folder and choose exactly which project files or exports to upload.',
      meta: `Active project: ${cleanTitle}`,
      primary: true,
    },
    {
      id: 'open',
      title: 'Open a project from Google Drive',
      description:
        'Pick any .hfproj.json file or externalized project folder anywhere in your Drive to load into Studio.',
      meta: folderName ? `Or load from "${folderName}"` : 'Browse any file via Google Picker',
    },
    {
      id: 'browse',
      title: folderName ? 'Browse or change Drive folder' : 'Choose a Google Drive folder',
      description: folderName
        ? `View files inside "${folderName}", create a subfolder, switch locations, or archive old versions.`
        : 'Pick an existing folder, create a new folder, or paste a Google Drive folder link.',
      meta: folderName ? `Current folder: ${folderName}` : 'No folder chosen yet',
    },
    {
      id: 'composer',
      title:
        ctx.studioMode === 'composer'
          ? 'Continue in Page Composer'
          : 'Go to Multi-Act Page Composer',
      description:
        ctx.studioMode === 'composer'
          ? 'Stay in Page Composer with Google Drive connected for multi-act compositions and ZIP exports.'
          : 'Switch to Page Composer to combine multiple acts and sync manifests or modular builds to Drive.',
    },
  ];
}

export function resolvePostLoginAction(actionId: PostLoginActionId): DriveActionResolution {
  switch (actionId) {
    case 'save':
      return { type: 'view', view: 'save' };
    case 'open':
      return { type: 'view', view: 'open' };
    case 'browse':
      return { type: 'view', view: 'browse' };
    case 'composer':
      return { type: 'composer' };
    case 'continue':
      return { type: 'close' };
  }
}

export type ResumableDriveActionId = 'save' | 'open' | 'browse';

export interface LastDriveAction {
  action: ResumableDriveActionId;
  folderName?: string;
  projectTitle?: string;
  updatedAt: number;
}

export interface ResumeDriveShortcut {
  action: ResumableDriveActionId;
  title: string;
  subtitle: string;
}

const LAST_DRIVE_ACTION_STORAGE_KEY = 'aveslution_hf_last_drive_action_v1';

function isResumableAction(value: unknown): value is ResumableDriveActionId {
  return value === 'save' || value === 'open' || value === 'browse';
}

/**
 * Reads non-sensitive UI shortcut metadata (last Drive action + folder display label)
 * from sessionStorage. OAuth tokens are never stored here.
 */
export function getLastDriveAction(
  storage?: Pick<Storage, 'getItem'> | null
): LastDriveAction | null {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.sessionStorage : null);
    if (!store) return null;
    const raw = store.getItem(LAST_DRIVE_ACTION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LastDriveAction>;
    if (!parsed || !isResumableAction(parsed.action)) return null;
    return {
      action: parsed.action,
      folderName: typeof parsed.folderName === 'string' ? parsed.folderName.trim() : undefined,
      projectTitle:
        typeof parsed.projectTitle === 'string' ? parsed.projectTitle.trim() : undefined,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function saveLastDriveAction(
  entry: Omit<LastDriveAction, 'updatedAt'> & { updatedAt?: number },
  storage?: Pick<Storage, 'setItem'> | null
): void {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.sessionStorage : null);
    if (!store) return;
    const payload: LastDriveAction = {
      action: entry.action,
      folderName: entry.folderName?.trim() || undefined,
      projectTitle: entry.projectTitle?.trim() || undefined,
      updatedAt: entry.updatedAt ?? Date.now(),
    };
    store.setItem(LAST_DRIVE_ACTION_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage errors
  }
}

export function buildResumeActionShortcut(
  lastAction: LastDriveAction | null,
  selectedFolder: SelectedDriveFolder | null
): ResumeDriveShortcut | null {
  if (!lastAction) return null;
  const folderLabel = selectedFolder?.name?.trim() || lastAction.folderName?.trim() || '';

  if (lastAction.action === 'save') {
    return {
      action: 'save',
      title: folderLabel
        ? `Quick Save back to "${folderLabel}"`
        : 'Resume saving current project',
      subtitle: lastAction.projectTitle
        ? `Last saved: ${lastAction.projectTitle}`
        : 'Jump straight back to your Drive save checklist',
    };
  }

  if (lastAction.action === 'open') {
    return {
      action: 'open',
      title: folderLabel
        ? `Open another project from "${folderLabel}"`
        : 'Resume opening a project from Drive',
      subtitle: 'Jump straight back to the Drive file & folder picker',
    };
  }

  return {
    action: 'browse',
    title: folderLabel ? `Resume browsing "${folderLabel}"` : 'Resume managing Drive folders',
    subtitle: 'View saved files, create subfolders, or switch destination',
  };
}

