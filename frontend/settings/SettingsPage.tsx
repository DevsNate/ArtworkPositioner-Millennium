// Millennium settings page. Reads everything from the store; no timers.
import { useSyncExternalStore, type ReactNode } from 'react';
import { DialogButton, DropdownItem, Field, Focusable, PanelSection, SliderField, Toggle } from 'millennium';
import { OFFSET_MAX, OFFSET_MIN } from '../core/geometry';
import type { Mode } from '../core/keys';
import { HERO_AREA_MAX, HERO_AREA_MIN, HERO_HEIGHT_MAX, HERO_HEIGHT_MIN, PAGE_PREF_STEP } from '../core/page-prefs';
import { DONE_BUTTON_POSITIONS, HOOK_LABELS, type HookName, type LogoConfig, type Store } from '../core/store';
import { settingsStyles } from './styles';

const MODE_LABEL: Record<Mode, string> = { desktop: 'Desktop', bigpicture: 'Big Picture' };

function gameName(appid: number): string {
  try {
    const name = (globalThis as any).appStore?.GetAppOverviewByAppID?.(appid)?.display_name;
    return typeof name === 'string' && name ? name : `App ${appid}`;
  } catch {
    return `App ${appid}`;
  }
}

function pickFile(owner: HTMLElement, onText: (text: string) => void) {
  const input = owner.ownerDocument.createElement('input');
  input.type = 'file';
  input.accept = 'text/plain,application/json,.json,.txt';
  input.style.display = 'none';
  input.onchange = () => {
    const file = input.files?.[0];
    input.remove();
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === 'string' && onText(reader.result);
    reader.readAsText(file);
  };
  owner.appendChild(input);
  input.click();
}

function exportLogoData(text: string) {
  const url = `data:text/plain;base64,${btoa(unescape(encodeURIComponent(text)))}`;
  const client = (globalThis as any).SteamClient;
  if (client?.Browser?.StartDownload) client.Browser.StartDownload(url);
}

const Notice = ({ tone, children }: { tone: 'warn' | 'info'; children: ReactNode }) => (
  <div className={`ap-notice ap-notice-${tone}`}>{children}</div>
);

export function createSettingsPage(store: Store) {
  const useStore = () => useSyncExternalStore(store.subscribe, store.getVersion);

  const ConfigToggle = ({ name, label, description }: { name: 'context_menu' | 'show_button'; label: string; description: string }) => (
    <Field label={label} description={description} bottomSeparator="standard" focusable>
      <Toggle value={store.getConfig()[name]} onChange={(value: boolean) => store.setConfig({ [name]: value } as Partial<LogoConfig>)} />
    </Field>
  );

  const NullableSlider = (props: { label: string; description: string; value: number | null; fallback: number; min: number; max: number; suffix: string; onChange(value: number | null): void }) => (
    <div className="ap-slider-row">
      <SliderField
        label={props.label}
        description={props.value === null ? `${props.description} Currently Steam's own.` : props.description}
        value={props.value ?? props.fallback}
        min={props.min}
        max={props.max}
        step={PAGE_PREF_STEP}
        showValue
        editableValue
        valueSuffix={props.suffix}
        onChange={(value) => props.onChange(value)}
      />
      <DialogButton className="ap-small-button" disabled={props.value === null} onClick={() => props.onChange(null)}>Use Steam's</DialogButton>
    </div>
  );

  const HeroControls = ({ appid, mode }: { appid: number; mode: Mode }) => {
    const offset = store.getHeroOffset(appid, mode);
    const axis = (key: 'x' | 'y', label: string) => (
      <div className="ap-slider-row">
        <SliderField
          label={label}
          value={offset[key]}
          min={OFFSET_MIN}
          max={OFFSET_MAX}
          step={1}
          showValue
          editableValue
          valueSuffix=" px"
          resetValue={0}
          onChange={(value) => store.setHeroOffset(appid, mode, { [key]: value })}
        />
        <DialogButton className="ap-small-button" disabled={offset[key] === 0} onClick={() => store.setHeroOffset(appid, mode, { [key]: 0 })}>Center</DialogButton>
      </div>
    );
    return (
      <div className="ap-game">
        <div className="ap-game-title">{gameName(appid)} <span className="ap-game-mode">{MODE_LABEL[mode]}</span></div>
        {axis('x', 'Horizontal offset')}
        {axis('y', 'Vertical offset')}
        <Focusable className="ap-actions" flow-children="row">
          <DialogButton onClick={() => store.beginEdit('hero', appid, mode)}>Adjust Hero on Page</DialogButton>
          <DialogButton onClick={() => store.beginEdit('logo', appid, mode)}>Adjust Logo Position</DialogButton>
        </Focusable>
      </div>
    );
  };

  const HookStatus = () => {
    const pageSeen = store.hookSeen('logoBox') || store.hookSeen('heroStyle') || store.hookSeen('overlay');
    const rows = (Object.keys(HOOK_LABELS) as HookName[]).map((name) => {
      const seen = store.hookSeen(name);
      let status = 'Active';
      if (!seen) {
        if (name === 'menu') status = "Open a game's menu to check";
        else if (name === 'heroMenu') status = 'Right-click the header artwork to check';
        else if (name === 'applyLogoBox' && !store.hookSeen('logoBox')) status = 'Open a game page to check';
        else if (!pageSeen) status = 'Open a game page to check';
        else if (name === 'applyLogoBox') status = 'Shows once a game with a logo is open';
        else status = 'Inactive: Steam changed. Waiting for a plugin update.';
      }
      return (
        <div key={name} className={`ap-hook ${seen ? 'ap-hook-ok' : ''}`}>
          <span>{HOOK_LABELS[name]}</span>
          <span className="ap-hook-status">{status}</span>
        </div>
      );
    });
    return <div className="ap-hooks">{rows}</div>;
  };

  return function SettingsPage() {
    useStore();
    if (store.loadFailed()) {
      return (
        <div className="ap-settings">
          <style>{settingsStyles}</style>
          <Notice tone="warn">
            Your saved positions couldn't be read, so Steam's own layout is showing and nothing will be saved until Steam
            restarts. Your files in <code>millennium/plugins/artwork-positioner</code> are untouched.
          </Notice>
        </div>
      );
    }
    if (!store.isLoaded()) return <div className="ap-settings">Loading…</div>;
    const config = store.getConfig();
    const prefs = store.getPagePrefs();
    const headers = store.openHeaders();
    const saveError = store.lastSaveError();

    return (
      <div className="ap-settings">
        <style>{settingsStyles}</style>
        {store.standingDown() && (
          <Notice tone="warn">
            The rewrite is paused while the legacy Artwork &amp; Logo Positioner 1.1 is running. Disable the old version in
            Millennium (or delete <code>plugin.json</code> and <code>.millennium</code> from <code>millennium/plugins/artwork-positioner</code>), then restart Steam.
            Your saved positions are kept.
          </Notice>
        )}
        {!store.standingDown() && store.hasLegacyCode() && (
          <Notice tone="info">
            Version 1.1's files are still in <code>millennium/plugins/artwork-positioner</code>. You can delete <code>plugin.json</code>,
            <code>.millennium</code>, <code>backend</code> and <code>frontend</code> there; keep the <code>.json</code> files, which hold your positions.
          </Notice>
        )}
        {saveError && <Notice tone="warn">Some changes could not be saved ({saveError}). Unsaved changes will be lost when Steam restarts.</Notice>}

        <PanelSection title="CURRENT GAME">
          {headers.length === 0
            ? <div className="ap-muted">Open a game's page in the library to adjust its hero and logo.</div>
            : headers.map((header) => <HeroControls key={`${header.mode}:${header.appid}`} appid={header.appid} mode={header.mode} />)}
        </PanelSection>

        <PanelSection title="LOGO PREFERENCES">
          <ConfigToggle name="context_menu" label="Context menu shortcut" description="Add Adjust Logo Position and Adjust Hero Position to a game's menu while its page is open." />
          <ConfigToggle name="show_button" label="Page shortcut" description="Show a Move Logo button on the game page header (Desktop, on hover)." />
          <DropdownItem
            label="Done button position"
            description="Where Done, Cancel and Reset appear while editing."
            rgOptions={DONE_BUTTON_POSITIONS}
            selectedOption={config.done_button_position}
            onChange={(option: { data: LogoConfig['done_button_position'] }) => store.setConfig({ done_button_position: option.data })}
          />
          <Focusable className="ap-actions" flow-children="row">
            <DialogButton onClick={(event: any) => pickFile(event.currentTarget as HTMLElement, (text) => {
              if (!store.importLogoData(text)) console.warn('[artwork-positioner] Import ignored: not a logo database');
            })}>Import logo database</DialogButton>
            <DialogButton onClick={() => exportLogoData(store.exportLogoData())}>Export logo database</DialogButton>
          </Focusable>
        </PanelSection>

        <PanelSection title="GAME PAGE PREFERENCES (DESKTOP)">
          <DropdownItem
            label="Header width"
            description="Full width stretches the hero edge to edge."
            rgOptions={[{ data: 'original', label: "Steam's own" }, { data: 'full', label: 'Full width' }]}
            selectedOption={prefs.gamePageHeroWidth}
            onChange={(option: { data: 'original' | 'full' }) => store.setPagePrefs({ gamePageHeroWidth: option.data })}
          />
          <NullableSlider label="Header height" description="Height of the game header, in percent of the window." value={prefs.gamePageHeroArea} fallback={28} min={HERO_AREA_MIN} max={HERO_AREA_MAX} suffix=" vh" onChange={(value) => store.setPagePrefs({ gamePageHeroArea: value })} />
          <NullableSlider label="Hero height" description="Height of the hero image inside the header." value={prefs.gamePageHeroHeight} fallback={100} min={HERO_HEIGHT_MIN} max={HERO_HEIGHT_MAX} suffix=" %" onChange={(value) => store.setPagePrefs({ gamePageHeroHeight: value })} />
        </PanelSection>

        <PanelSection title="STEAM HOOKS">
          <HookStatus />
        </PanelSection>
      </div>
    );
  };
}
