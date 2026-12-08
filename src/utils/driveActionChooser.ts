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
