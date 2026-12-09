import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  DRIVE_SUBVIEW_TABS,
  buildPostLoginActions,
  buildResumeActionShortcut,
  getInitialDriveDrawerView,
  getLastDriveAction,
  resolvePostLoginAction,
  saveLastDriveAction,
} from './driveActionChooser';

describe('Google post-login action chooser logic', () => {
  it('defaults to the action chooser view when opening Drive after sign-in', () => {
    assert.equal(getInitialDriveDrawerView(), 'choose');
  });

  it('builds context-aware options when no folder is selected yet', () => {
    const actions = buildPostLoginActions({
      activeProjectTitle: 'Celestial Sunken Observatory',
      selectedFolder: null,
      studioMode: 'guided',
    });

    assert.equal(actions.length, 4);
    assert.deepEqual(
      actions.map((a) => a.id),
      ['save', 'open', 'browse', 'composer']
    );
    assert.equal(actions[0].primary, true);
    assert.match(actions[0].meta ?? '', /Celestial Sunken Observatory/);
    assert.equal(actions[2].title, 'Choose a Google Drive folder');
    assert.equal(actions[3].title, 'Go to Multi-Act Page Composer');
  });

  it('adapts labels and metadata when a folder is selected and user is in Page Composer', () => {
    const actions = buildPostLoginActions({
      activeProjectTitle: '   ',
      selectedFolder: { id: 'folder_123', name: 'Client Showcase' },
      studioMode: 'composer',
    });

    assert.match(actions[0].description, /Client Showcase/);
    assert.match(actions[0].meta ?? '', /Untitled Project/);
    assert.match(actions[1].meta ?? '', /Client Showcase/);
    assert.equal(actions[2].title, 'Browse or change Drive folder');
    assert.match(actions[2].meta ?? '', /Client Showcase/);
    assert.equal(actions[3].title, 'Continue in Page Composer');
  });

  it('resolves every post-login action to the right drawer view or navigation target', () => {
    assert.deepEqual(resolvePostLoginAction('save'), { type: 'view', view: 'save' });
    assert.deepEqual(resolvePostLoginAction('open'), { type: 'view', view: 'open' });
    assert.deepEqual(resolvePostLoginAction('browse'), { type: 'view', view: 'browse' });
    assert.deepEqual(resolvePostLoginAction('composer'), { type: 'composer' });
    assert.deepEqual(resolvePostLoginAction('continue'), { type: 'close' });
  });

  it('exposes the three sub-view tabs in save -> open -> browse order', () => {
    assert.deepEqual(
      DRIVE_SUBVIEW_TABS.map((t) => t.id),
      ['save', 'open', 'browse']
    );
  });

  it('stores and builds a resume-last-action shortcut after Drive reconnect', () => {
    const storeMap = new Map<string, string>();
    const mockStorage = {
      getItem: (k: string) => storeMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storeMap.set(k, v);
      },
    };

    assert.equal(getLastDriveAction(mockStorage), null);
    saveLastDriveAction(
      {
        action: 'save',
        folderName: 'Client Showcase',
        projectTitle: 'Celestial Observatory',
      },
      mockStorage
    );
    const saved = getLastDriveAction(mockStorage);
    assert.ok(saved);
    assert.equal(saved.action, 'save');
    assert.equal(saved.folderName, 'Client Showcase');

    const shortcut = buildResumeActionShortcut(saved, null);
    assert.ok(shortcut);
    assert.equal(shortcut.action, 'save');
    assert.equal(shortcut.title, 'Quick Save back to "Client Showcase"');
    assert.match(shortcut.subtitle, /Celestial Observatory/);

    // Current selected folder overrides older folder name label
    const updatedShortcut = buildResumeActionShortcut(saved, {
      id: 'f2',
      name: 'Q4 Deliverables',
    });
    assert.equal(updatedShortcut?.title, 'Quick Save back to "Q4 Deliverables"');
  });
});

